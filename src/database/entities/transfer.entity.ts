import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type TransferStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'BLOCKED';

@Entity('transfers')
@Index(['tenantId', 'id'])
@Index(['tenantId', 'idempotencyKey'], { unique: true })
@Index(['providerTransactionId'])
@Index(['status', 'updatedAt'])
export class Transfer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column('uuid')
  investorId: string;

  @Column()
  idempotencyKey: string;

  @Column({ nullable: true })
  providerTransactionId?: string | null;

  @Column()
  asset: string;

  @Column('numeric', { precision: 30, scale: 10 })
  amount: string;

  @Column({ default: 'PENDING' })
  status: TransferStatus;

  @Column({ type: 'text', nullable: true })
  failureReason?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  lastProviderPayload?: Record<string, unknown> | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
