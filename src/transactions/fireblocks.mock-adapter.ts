import { Injectable } from '@nestjs/common';
import { v4 as uuid } from 'uuid';
import { FireblocksAdapter, FireblocksTransferRequest, FireblocksTransferResult } from './fireblocks.interface';

@Injectable()
export class MockFireblocksAdapter implements FireblocksAdapter {
  private readonly states = new Map<string, FireblocksTransferResult>();

  async initiateTransfer(_input: FireblocksTransferRequest): Promise<FireblocksTransferResult> {
    const result = { id: `mock-${uuid()}`, status: 'PENDING' as const };
    this.states.set(result.id, result);
    return result;
  }

  async getTransaction(id: string): Promise<FireblocksTransferResult> {
    return this.states.get(id) ?? { id, status: 'PENDING' };
  }
}
