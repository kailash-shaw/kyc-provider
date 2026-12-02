import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { TransactionsService } from '../transactions/transactions.service';
import { FireblocksAdapter } from '../transactions/fireblocks.interface';
import { Inject } from '@nestjs/common';
import { FIREBLOCKS_ADAPTER } from '../transactions/fireblocks.interface';

@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(
    private readonly transactions: TransactionsService,
    @Inject(FIREBLOCKS_ADAPTER) private readonly fireblocks: FireblocksAdapter,
    private readonly config: ConfigService,
  ) {}

  // The assessment asks for recovery if a callback is missed. Poll stale PENDING
  // provider transactions and apply the provider's current status.
  @Cron(CronExpression.EVERY_MINUTE)
  async reconcileStaleTransfers() {
    const lookback = this.config.get<number>('RECONCILIATION_LOOKBACK_MINUTES', 1440);
    const staleBefore = new Date(Date.now() - Math.min(lookback, 1440) * 60_000);
    const pending = await this.transactions.findPendingForReconciliation(staleBefore);

    for (const transfer of pending) {
      if (!transfer.providerTransactionId) continue;
      try {
        const provider = await this.fireblocks.getTransaction(transfer.providerTransactionId);
        await this.transactions.applyProviderStatus(
          provider.id,
          provider.status,
          { reconciliation: true, providerStatus: provider.status },
        );
      } catch (error) {
        this.logger.warn(`Could not reconcile transfer ${transfer.id}: ${error instanceof Error ? error.message : 'unknown error'}`);
      }
    }
  }
}
