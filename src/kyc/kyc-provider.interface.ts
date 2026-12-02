export interface KycProvider {
  getInvestor(investorId: string): Promise<unknown>;
}
export const KYC_PROVIDER = Symbol('KYC_PROVIDER');
