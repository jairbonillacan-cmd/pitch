import { NextResponse } from "next/server";
import { z } from "zod";
import { createSanitizedErrorPayload } from "@pitchlab/contracts";
import {
  createTransferRequest,
  ensureUserSpeiReference,
  listUserTransferRequests,
  quoteTransferAmountCentavos,
  type TransferPlanInterval,
} from "@pitchlab/db";
import {
  ApiGuardHttpError,
  readBoundedJson,
  withMemberMutation,
  withSessionRead,
} from "../../../../src/server/api-guards";
import { getTransferBankConfig, paymentMode } from "../../../../src/server/billing/payment-mode";
import { recordMemberFunnelIfConsented } from "../../../../src/server/funnel";
import { serializeTransferRequest } from "../../../../src/server/member-plan";
import { extractReceiptFields } from "./receipt-fields";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OptionalNullableTextSchema = z.string().max(240).nullable().optional();

const TransferDateSchema = z
  .union([
    z.null(),
    z.literal(""),
    z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  ])
  .optional();

const NumericInputSchema = z
  .union([z.null(), z.literal(""), z.number().finite(), z.string().trim().max(32)])
  .optional();

const CreateTransferBodySchema = z
  .object({
    planInterval: z.enum(["monthly", "annual"]),
    originBank: OptionalNullableTextSchema,
    receiptReference: OptionalNullableTextSchema,
    payerName: OptionalNullableTextSchema,
    userNote: z.string().max(500).nullable().optional(),
    transferDate: TransferDateSchema,
    reportedAmountCentavosMxn: NumericInputSchema,
    reportedAmountMxn: NumericInputSchema,
  })
  .strict();

export const GET = withSessionRead(
  {
    bucket: "me-transfers-read",
    allowBeta: false,
    limit: 60,
    windowMs: 60_000,
  },
  async ({ user }) => {
    const [monthly, annual, rows, speiReferenceCode] = await Promise.all([
      quoteTransferAmountCentavos(user.db, user.userId, "monthly"),
      quoteTransferAmountCentavos(user.db, user.userId, "annual"),
      listUserTransferRequests(user.db, user.userId, 20),
      ensureUserSpeiReference(user.db, user.userId),
    ]);

    const history = rows.map(serializeTransferRequest);
    const activePending = history.find((item) => item.status === "pending_review") ?? null;

    return NextResponse.json({
      paymentMode: paymentMode(),
      speiReferenceCode,
      bank: getTransferBankConfig(),
      quotes: { monthly, annual },
      activePending,
      history,
    });
  },
);

export const POST = withMemberMutation(
  {
    bucket: "me-transfers-create",
    limit: 5,
    windowMs: 3_600_000,
    failClosed: true,
  },
  async ({ request, user }) => {
    const rawBody: unknown = await readBoundedJson(request, 32_768).catch((err) => {
      if (err instanceof ApiGuardHttpError) throw err;
      return null;
    });
    const parsed = CreateTransferBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      const payload = createSanitizedErrorPayload(
        "INVALID_TRANSFER_REQUEST",
        "Selecciona un plan válido (mensual o anual) y revisa los datos del comprobante.",
      );
      return NextResponse.json({ ...payload, error: payload.message }, { status: 400 });
    }

    const planInterval: TransferPlanInterval = parsed.data.planInterval;
    const extracted = extractReceiptFields(parsed.data);
    if (!extracted.ok) {
      const payload = createSanitizedErrorPayload("INVALID_TRANSFER_AMOUNT", extracted.message);
      return NextResponse.json({ ...payload, error: payload.message }, { status: 400 });
    }

    const now = new Date();
    const res = await createTransferRequest(user.db, {
      userId: user.userId,
      planInterval,
      ...extracted.fields,
      now,
    });

    if (!res.ok) {
      if (res.reason === "solicitud_pendiente_existente") {
        return NextResponse.json(
          {
            error:
              "Ya tienes una transferencia pendiente de revisión. Puedes actualizar sus datos o cancelarla.",
            reason: res.reason,
            activePending: res.existing ? serializeTransferRequest(res.existing) : null,
          },
          { status: 409 },
        );
      }
      return NextResponse.json(
        {
          error: "No pudimos crear la solicitud. Revisa los datos e intenta otra vez.",
          reason: res.reason,
        },
        { status: 400 },
      );
    }

    await recordMemberFunnelIfConsented(
      user.db,
      user.userId,
      "spei_transfer",
      "/app/account",
      { planInterval, transferId: res.request.id },
      now,
    );

    return NextResponse.json(
      {
        ok: true,
        speiReferenceCode: res.request.referenceCode,
        request: serializeTransferRequest(res.request),
        bank: getTransferBankConfig(),
      },
      { status: 201 },
    );
  },
);
