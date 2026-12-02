import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Transfer } from '../database/entities/transfer.entity';
import { Investor } from '../database/entities/investor.entity';
import { TransactionsController } from './transactions.controller';
import { FireblocksWebhookController } from './fireblocks-webhook.controller';
import { TransactionsService } from './transactions.service';
import { FIREBLOCKS_ADAPTER } from './fireblocks.interface';
import { MockFireblocksAdapter } from './fireblocks.mock-adapter';
import { FireblocksHttpAdapter } from './fireblocks.http-adapter';

@Module({
  imports: [TypeOrmModule.forFeature([Transfer, Investor])],
  controllers: [TransactionsController, FireblocksWebhookController],
  providers: [
    TransactionsService,
    MockFireblocksAdapter,
    FireblocksHttpAdapter,
    {
      provide: FIREBLOCKS_ADAPTER,
      inject: [ConfigService, MockFireblocksAdapter, FireblocksHttpAdapter],
      useFactory: (config: ConfigService, mock: MockFireblocksAdapter, real: FireblocksHttpAdapter) =>
        config.get('FIREBLOCKS_MODE', 'mock') === 'live' ? real : mock,
    },
  ],
  exports: [TransactionsService],
})
export class TransactionsModule {}
