import { NextResponse } from "next/server";
import { z } from "zod";
import { createSanitizedErrorPayload } from "@pitchlab/contracts";
import { cancelTransferRequest, submitTransferReceipt } from "@pitchlab/db";
import {
  ApiGuardHttpError,
  readBoundedJson,
  withMemberMutation,
  type GuardedRouteHandler,
  type MemberMutationContext,
} from "../../../../../src/server/api-guards";
import { serializeTransferRequest } from "../../../../../src/server/member-plan";
import { UUID_RE } from "../../../../../src/server/transfer-helpers";
import { extractReceiptFields } from "../receipt-fields";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TransferIdParamsSchema = z
  .object({
    id: z.string().regex(UUID_RE),
  })
  .strict();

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

const PatchTransferReceiptSchema = z
  .object({
    originBank: OptionalNullableTextSchema,
    receiptReference: OptionalNullableTextSchema,
    payerName: OptionalNullableTextSchema,
    userNote: z.string().max(500).nullable().optional(),
    transferDate: TransferDateSchema,
    reportedAmountCentavosMxn: NumericInputSchema,
    reportedAmountMxn: NumericInputSchema,
  })
  .strict();

export const PATCH: GuardedRouteHandler<{ id: string }> = withMemberMutation(
  {
    bucket: "me-transfers-receipt",
    limit: 20,
    windowMs: 3_600_000,
    failClosed: true,
  },
  async ({ request, params, user }: MemberMutationContext<{ id: string }>) => {
    const parsedParams = TransferIdParamsSchema.safeParse(params);
    if (!parsedParams.success) {
      const payload = createSanitizedErrorPayload("INVALID_TRANSFER_ID", "Solicitud inválida.");
      return NextResponse.json({ ...payload, error: payload.message }, { status: 400 });
    }

    const rawBody: unknown = await readBoundedJson(request, 32_768).catch((err) => {
      if (err instanceof ApiGuardHttpError) throw err;
      return null;
    });
    const parsedBody = PatchTransferReceiptSchema.safeParse(rawBody);
    if (!parsedBody.success) {
      const payload = createSanitizedErrorPayload(
        "INVALID_TRANSFER_RECEIPT",
        "Revisa los datos del comprobante de transferencia.",
      );
      return NextResponse.json({ ...payload, error: payload.message }, { status: 400 });
    }

    const extracted = extractReceiptFields(parsedBody.data);
    if (!extracted.ok) {
      const payload = createSanitizedErrorPayload("INVALID_TRANSFER_AMOUNT", extracted.message);
      return NextResponse.json({ ...payload, error: payload.message }, { status: 400 });
    }

    const res = await submitTransferReceipt(user.db, {
      requestId: parsedParams.data.id,
      userId: user.userId,
      ...extracted.fields,
      now: new Date(),
    });

    if (!res.ok) {
      if (res.reason === "no_encontrada") {
        return NextResponse.json({ error: "No encontramos esa solicitud." }, { status: 404 });
      }
      if (res.reason === "no_pendiente") {
        return NextResponse.json(
          { error: "Esta solicitud ya fue resuelta o cancelada y no puede editarse." },
          { status: 409 },
        );
      }
      return NextResponse.json({ error: "Monto reportado inválido." }, { status: 400 });
    }

    return NextResponse.json({ ok: true, request: serializeTransferRequest(res.request) });
  },
);

export const DELETE: GuardedRouteHandler<{ id: string }> = withMemberMutation(
  {
    bucket: "me-transfers-cancel",
    limit: 20,
    windowMs: 3_600_000,
    failClosed: true,
    requireJson: false,
  },
  async ({ params, user }: MemberMutationContext<{ id: string }>) => {
    const parsedParams = TransferIdParamsSchema.safeParse(params);
    if (!parsedParams.success) {
      const payload = createSanitizedErrorPayload("INVALID_TRANSFER_ID", "Solicitud inválida.");
      return NextResponse.json({ ...payload, error: payload.message }, { status: 400 });
    }

    const res = await cancelTransferRequest(user.db, {
      requestId: parsedParams.data.id,
      userId: user.userId,
      now: new Date(),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: "La solicitud ya fue resuelta o no está pendiente." },
        { status: 404 },
      );
    }

    return NextResponse.json({ ok: true, request: serializeTransferRequest(res.request) });
  },
);
