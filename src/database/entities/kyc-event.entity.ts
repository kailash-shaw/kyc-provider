import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('kyc_events')
@Index(['providerEventId'], { unique: true })
export class KycEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  providerEventId: string;

  @Column('uuid')
  investorId: string;

  @Column()
  newStatus: string;

  @Column({ default: 'received' })
  processingStatus: 'received' | 'processed' | 'failed';

  @Column({ type: 'text', nullable: true })
  failureReason?: string | null;

  @CreateDateColumn()
  receivedAt: Date;
}
