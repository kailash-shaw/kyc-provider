import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { FireblocksAdapter, FireblocksTransferRequest, FireblocksTransferResult } from './fireblocks.interface';

/**
 * Integration seam only. Fireblocks production authentication requires signed JWTs
 * and request formats defined by the Fireblocks API/SDK version you adopt.
 * Complete this adapter against the vendor SDK and never invent signatures.
 */
@Injectable()
export class FireblocksHttpAdapter implements FireblocksAdapter {
  constructor(private readonly config: ConfigService) {}

  private assertConfigured() {
    if (!this.config.get('FIREBLOCKS_API_URL') || !this.config.get('FIREBLOCKS_API_KEY')) {
      throw new ServiceUnavailableException('Fireblocks configuration is incomplete');
    }
  }

  async initiateTransfer(input: FireblocksTransferRequest): Promise<FireblocksTransferResult> {
    this.assertConfigured();
    // Placeholder endpoint contract: replace with the exact Fireblocks SDK call.
    const response = await axios.post(
      `${this.config.get('FIREBLOCKS_API_URL')}/v1/transfers`,
      input,
      { headers: { 'X-API-Key': this.config.get('FIREBLOCKS_API_KEY') }, timeout: 15000 },
    );
    return { id: response.data.id, status: response.data.status ?? 'PENDING' };
  }

  async getTransaction(id: string): Promise<FireblocksTransferResult> {
    this.assertConfigured();
    const response = await axios.get(
      `${this.config.get('FIREBLOCKS_API_URL')}/v1/transactions/${id}`,
      { headers: { 'X-API-Key': this.config.get('FIREBLOCKS_API_KEY') }, timeout: 15000 },
    );
    return { id, status: response.data.status };
  }
}
