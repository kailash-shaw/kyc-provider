import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { Investor } from '../database/entities/investor.entity';
import { KycEvent } from '../database/entities/kyc-event.entity';
import { KycController } from './kyc.controller';
import { KycService } from './kyc.service';
import { KycTokenManager } from './kyc-token-manager.service';
import { KycRetryService } from './kyc-retry.service';
import { KycEventsProcessor } from './kyc-events.processor';

@Module({
  imports: [
    TypeOrmModule.forFeature([Investor, KycEvent]),
    BullModule.registerQueue({ name: 'kyc-events' }),
  ],
  controllers: [KycController],
  providers: [KycService, KycTokenManager, KycRetryService, KycEventsProcessor],
  exports: [KycService, KycTokenManager, KycRetryService],
})
export class KycModule {}
