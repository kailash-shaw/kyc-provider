import { Module } from '@nestjs/common';
import { ReconciliationService } from './reconciliation.service';
import { TransactionsModule } from '../transactions/transactions.module';

@Module({
  imports: [TransactionsModule],
  providers: [ReconciliationService],
})
export class ReconciliationModule {}
