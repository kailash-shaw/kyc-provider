import { Body, Controller, HttpCode, HttpStatus, Logger, Post } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { Repository } from 'typeorm';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { KycWebhookDto } from './dto/kyc-webhook.dto';
import { KycEvent } from '../database/entities/kyc-event.entity';

@ApiTags('kyc')
@Controller('webhooks/kyc')
export class KycController {
  private readonly logger = new Logger(KycController.name);

  constructor(
    @InjectRepository(KycEvent) private readonly events: Repository<KycEvent>,
    @InjectQueue('kyc-events') private readonly queue: Queue,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Receive KYC provider webhook; persist/dedupe then enqueue processing' })
  @ApiResponse({ status: 200, description: 'Event accepted (new or duplicate)' })
  @ApiResponse({ status: 400, description: 'Invalid payload — missing or malformed required fields' })
  async receiveWebhook(@Body() payload: KycWebhookDto) {
    // Production note: verify provider signature/HMAC before accepting this payload.
    // Persist the unique provider event id before acknowledging to avoid losing accepted events.
    let event: KycEvent;
    try {
      event = await this.events.save(this.events.create({
        providerEventId: payload.event_id,
        investorId: payload.investor_id,
        newStatus: payload.new_status,
        processingStatus: 'received',
      }));
    } catch (error) {
      // PostgreSQL unique constraint means this provider event has already been accepted.
      if (this.isUniqueViolation(error)) {
        return { received: true, duplicate: true };
      }
      throw error;
    }

    await this.queue.add('process-kyc-event', { eventId: event.id }, {
      attempts: 5,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    });

    return { received: true, duplicate: false };
  }

  private isUniqueViolation(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error &&
      (error as { code?: string }).code === '23505';
  }
}
