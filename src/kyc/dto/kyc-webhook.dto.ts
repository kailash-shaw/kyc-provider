import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsISO8601, IsUUID } from 'class-validator';

export class KycWebhookDto {
  @ApiProperty({ description: 'Unique provider event UUID; used as the idempotency key', format: 'uuid' })
  @IsUUID()
  event_id: string;

  @ApiProperty({ description: 'Investor UUID from the KYC provider', format: 'uuid' })
  @IsUUID()
  investor_id: string;

  @ApiProperty({ description: 'New KYC status assigned by the provider', enum: ['approved', 'rejected', 'pending'] })
  @IsIn(['approved', 'rejected', 'pending'])
  new_status: 'approved' | 'rejected' | 'pending';

  @ApiProperty({ description: 'ISO 8601 timestamp of the event from the provider', example: '2026-11-01T12:00:00.000Z' })
  @IsISO8601()
  timestamp: string;
}
