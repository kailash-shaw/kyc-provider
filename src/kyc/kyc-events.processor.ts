import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { KycEvent } from '../database/entities/kyc-event.entity';
import { KycService } from './kyc.service';

@Processor('kyc-events')
export class KycEventsProcessor extends WorkerHost {
  constructor(
    @InjectRepository(KycEvent) private readonly events: Repository<KycEvent>,
    private readonly kyc: KycService,
  ) { super(); }

  async process(job: Job<{ eventId: string }>): Promise<void> {
    const event = await this.events.findOne({ where: { id: job.data.eventId } });
    if (!event || event.processingStatus === 'processed') return;

    try {
      await this.kyc.updateInvestorStatus(
        event.investorId,
        event.newStatus as 'approved' | 'rejected' | 'pending',
      );
      event.processingStatus = 'processed';
      event.failureReason = null;
      await this.events.save(event);
    } catch (error) {
      event.processingStatus = 'failed';
      event.failureReason = error instanceof Error ? error.message : 'Unknown processing error';
      await this.events.save(event);
      throw error; // BullMQ can retry the job according to queue policy.
    }
  }
}
