import api from "../api/client";
import { API_ENDPOINTS } from "../api/endpoints";
import { BeneficiaryResponse } from "../types/beneficiary";

export const getAllBeneficiaries = async (activeOnly = true): Promise<BeneficiaryResponse[]> => {
  const res = await api.get(API_ENDPOINTS.BENEFICIARIES.BASE, { params: { activeOnly } });
  return res.data;
};

export const createBeneficiary = async (payload: { name: string; description?: string }): Promise<BeneficiaryResponse> => {
  const res = await api.post(API_ENDPOINTS.BENEFICIARIES.BASE, payload);
  return res.data;
};

export const updateBeneficiary = async (
  beneficiaryId: number,
  payload: { name: string; description?: string }
): Promise<BeneficiaryResponse> => {
  const res = await api.put(API_ENDPOINTS.BENEFICIARIES.BY_ID(beneficiaryId), payload);
  return res.data;
};

export const deactivateBeneficiary = async (beneficiaryId: number): Promise<BeneficiaryResponse> => {
  const res = await api.delete(API_ENDPOINTS.BENEFICIARIES.BY_ID(beneficiaryId));
  return res.data;
};
