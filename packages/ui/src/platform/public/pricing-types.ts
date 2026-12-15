export interface PrecioTransferRequestSummary {
  id: string;
  planInterval: "monthly" | "annual";
  amountCentavosMxn: number;
  reportedAmountCentavosMxn: number | null;
  amountMismatch: boolean;
  referralDiscountApplied: boolean;
  referenceCode: string;
  originBank: string | null;
  receiptReference: string | null;
  payerName: string | null;
  transferDate: string | null;
  userNote: string | null;
  status: "pending_review" | "approved" | "rejected" | "canceled";
  rejectionReason: string | null;
  reviewedAtIso: string | null;
  couponExpiresAtIso: string | null;
  couponRedeemedAtIso: string | null;
  awaitingCouponRedemption: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface PrecioTransferContext {
  paymentMode: "transfer" | "stripe";
  accountsEnabled: boolean;
  viewerState: "guest" | "incomplete_signup" | "member" | "beta_preview";
  memberHandle: string | null;
  speiReferenceCode: string | null;
  bank: {
    configured: boolean;
    bank: string | null;
    beneficiary: string | null;
    clabe: string | null;
    clabeMasked: string | null;
    instructions: string | null;
    supportEmail: string;
  } | null;
  quotes: {
    monthlyCentavos: number;
    annualCentavos: number;
    referralDiscountApplied: boolean;
  };
  activePending: PrecioTransferRequestSummary | null;
  latestApproved: PrecioTransferRequestSummary | null;
  latestRejected: PrecioTransferRequestSummary | null;
  activePass: boolean;
}
