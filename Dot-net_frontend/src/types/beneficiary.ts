export interface BeneficiaryResponse {
  beneficiaryId: number;
  name: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RoyaltyLedgerResponse {
  royaltyLedgerId: number;
  beneficiaryId: number;
  beneficiaryName: string;
  productId: number;
  productTitle: string;
  amount: number;
  percentage: number;
  sourceType: string;
  createdAt: string;
}

export interface RoyaltySummaryResponse {
  beneficiaryId: number;
  beneficiaryName: string;
  totalEarned: number;
  transactionCount: number;
}
