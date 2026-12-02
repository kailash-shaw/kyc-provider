import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type KycStatus = 'pending' | 'approved' | 'rejected';

@Entity('investors')
@Index(['tenantId', 'id'])
export class Investor {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  @Index()
  tenantId: string;

  @Column()
  fullName: string;

  @Column({ default: 'pending' })
  kycStatus: KycStatus;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
