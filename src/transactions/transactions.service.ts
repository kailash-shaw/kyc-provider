import {
  ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Transfer } from '../database/entities/transfer.entity';
import { Investor } from '../database/entities/investor.entity';
import { FIREBLOCKS_ADAPTER, FireblocksAdapter } from './fireblocks.interface';
import { Inject } from '@nestjs/common';
import { CreateTransferDto } from './dto/create-transfer.dto';

@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transfer) private readonly transfers: Repository<Transfer>,
    @InjectRepository(Investor) private readonly investors: Repository<Investor>,
    @Inject(FIREBLOCKS_ADAPTER) private readonly fireblocks: FireblocksAdapter,
  ) {}

  async createTransfer(tenantId: string, idempotencyKey: string, dto: CreateTransferDto) {
    if (!idempotencyKey) throw new ConflictException('Idempotency-Key header is required');

    const existing = await this.transfers.findOne({ where: { idempotencyKey, tenantId } });
    if (existing) {
      if (existing.tenantId !== tenantId) throw new ForbiddenException('Not authorized');
      return { transactionId: existing.id, status: existing.status, duplicate: true };
    }

    const investor = await this.investors.findOne({
      where: { id: dto.investorId, tenantId },
    });
    if (!investor) throw new NotFoundException('Investor not found');
    if (investor.kycStatus !== 'approved') {
      throw new ConflictException('Investor must have approved KYC before transferring');
    }

    // Reserve an internal PENDING record before calling the provider. In production,
    // use an outbox/state machine to recover crashes between provider call and save.
    let transfer: Transfer;
    try {
      transfer = await this.transfers.save(this.transfers.create({
        tenantId,
        investorId: investor.id,
        idempotencyKey,
        asset: dto.asset,
        amount: dto.amount,
        status: 'PENDING',
      }));
    } catch (error) {
      // A concurrent request may have inserted the same tenant-scoped key first.
      if (this.isUniqueViolation(error)) {
        const raced = await this.transfers.findOne({ where: { idempotencyKey, tenantId } });
        if (raced) return { transactionId: raced.id, status: raced.status, duplicate: true };
      }
      throw error;
    }

    try {
      const providerResult = await this.fireblocks.initiateTransfer({
        externalId: transfer.id,
        asset: transfer.asset,
        amount: transfer.amount,
        sourceInvestorId: transfer.investorId,
      });
      transfer.providerTransactionId = providerResult.id;
      transfer.status = providerResult.status;
      await this.transfers.save(transfer);
    } catch (error) {
      // Do not blindly retry an uncertain money-moving call. Keep PENDING for reconciliation.
      transfer.failureReason = 'Provider initiation outcome is uncertain; reconciliation required';
      await this.transfers.save(transfer);
      throw error;
    }

    return {
      transactionId: transfer.id,
      status: transfer.status,
      statusUrl: `/api/transactions/${transfer.id}`,
      message: 'Transfer accepted; final settlement status is asynchronous',
    };
  }

  async getTransfer(tenantId: string, id: string) {
    const transfer = await this.transfers.findOne({ where: { id, tenantId } });
    if (!transfer) throw new NotFoundException('Transaction not found');
    return transfer;
  }

  async applyProviderStatus(providerId: string, status: Transfer['status'], payload: Record<string, unknown>) {
    const transfer = await this.transfers.findOne({ where: { providerTransactionId: providerId } });
    if (!transfer) throw new NotFoundException('Transaction not found');
    transfer.status = status;
    transfer.lastProviderPayload = payload;
    await this.transfers.save(transfer);
    return transfer;
  }

  private isUniqueViolation(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error &&
      (error as { code?: string }).code === '23505';
  }

  async findPendingForReconciliation(since: Date) {
    return this.transfers.createQueryBuilder('t')
      .where('t.status = :status', { status: 'PENDING' })
      .andWhere('t.updatedAt < :since', { since })
      .andWhere('t.providerTransactionId IS NOT NULL')
      .getMany();
  }
}
