export interface FireblocksTransferRequest {
  externalId: string;
  asset: string;
  amount: string;
  sourceInvestorId: string;
}
export interface FireblocksTransferResult {
  id: string;
  status: 'PENDING' | 'COMPLETED' | 'FAILED' | 'BLOCKED';
}
export interface FireblocksAdapter {
  initiateTransfer(input: FireblocksTransferRequest): Promise<FireblocksTransferResult>;
  getTransaction(providerTransactionId: string): Promise<FireblocksTransferResult>;
}
export const FIREBLOCKS_ADAPTER = Symbol('FIREBLOCKS_ADAPTER');
