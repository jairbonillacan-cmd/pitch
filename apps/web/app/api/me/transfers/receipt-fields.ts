import { parseStrictFiniteNumber } from "@pitchlab/contracts";
import type { ParsedReceiptFields } from "../../../../src/server/transfer-helpers";

export interface RawReceiptInput {
  readonly originBank?: string | null;
  readonly receiptReference?: string | null;
  readonly payerName?: string | null;
  readonly userNote?: string | null;
  readonly transferDate?: string | null;
  readonly reportedAmountCentavosMxn?: number | string | null;
  readonly reportedAmountMxn?: number | string | null;
}

export function extractReceiptFields(
  data: RawReceiptInput,
): { ok: true; fields: ParsedReceiptFields } | { ok: false; message: string } {
  const fields: ParsedReceiptFields = {};

  if (data.originBank !== undefined) fields.originBank = data.originBank;
  if (data.receiptReference !== undefined) fields.receiptReference = data.receiptReference;
  if (data.payerName !== undefined) fields.payerName = data.payerName;
  if (data.userNote !== undefined) fields.userNote = data.userNote;
  if (data.transferDate !== undefined) {
    fields.transferDate =
      data.transferDate === null || data.transferDate === "" ? null : data.transferDate;
  }

  if (data.reportedAmountCentavosMxn !== undefined) {
    if (data.reportedAmountCentavosMxn === null || data.reportedAmountCentavosMxn === "") {
      fields.reportedAmountCentavosMxn = null;
    } else {
      const val = parseStrictFiniteNumber(data.reportedAmountCentavosMxn);
      if (val === null || !Number.isInteger(val) || val <= 0 || val > 50_000_000) {
        return { ok: false, message: "El monto transferido debe ser mayor a $0 MXN." };
      }
      fields.reportedAmountCentavosMxn = val;
    }
  } else if (data.reportedAmountMxn !== undefined) {
    if (data.reportedAmountMxn === null || data.reportedAmountMxn === "") {
      fields.reportedAmountCentavosMxn = null;
    } else {
      const pesos = parseStrictFiniteNumber(data.reportedAmountMxn);
      if (pesos === null || pesos <= 0 || pesos > 500_000) {
        return { ok: false, message: "El monto transferido debe ser mayor a $0 MXN." };
      }
      fields.reportedAmountCentavosMxn = Math.round(pesos * 100);
    }
  }

  return { ok: true, fields };
}
