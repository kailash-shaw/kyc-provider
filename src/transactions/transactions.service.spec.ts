import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { TransactionsService } from './transactions.service';
import { Transfer } from '../database/entities/transfer.entity';
import { Investor } from '../database/entities/investor.entity';
import { FireblocksAdapter } from './fireblocks.interface';

/**
 * Unit tests for TransactionsService.
 * These tests do NOT hit a real database or Fireblocks. All dependencies are mocked.
 */
describe('TransactionsService', () => {
  let service: TransactionsService;
  let transfersRepo: jest.Mocked<any>;
  let investorsRepo: jest.Mocked<any>;
  let fireblocks: jest.Mocked<FireblocksAdapter>;

  const TENANT_A = 'tenant-a';
  const INVESTOR_A = 'investor-a';
  const IDEM_KEY = 'key-001';

  beforeEach(() => {
    transfersRepo = {
      findOne: jest.fn(),
      create: jest.fn((v) => v),
      save: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    investorsRepo = {
      findOne: jest.fn(),
    };
    fireblocks = {
      initiateTransfer: jest.fn(),
      getTransaction: jest.fn(),
    };
    service = new TransactionsService(transfersRepo, investorsRepo, fireblocks);
  });

  describe('createTransfer', () => {
    const dto = { investorId: INVESTOR_A, asset: 'USDC', amount: '10' };

    it('throws ConflictException when idempotency key is missing', async () => {
      await expect(service.createTransfer(TENANT_A, '', dto)).rejects.toBeInstanceOf(ConflictException);
    });

    it('returns existing transfer for a duplicate idempotency key (same tenant)', async () => {
      const existing = { id: 'txn-1', status: 'PENDING', tenantId: TENANT_A, idempotencyKey: IDEM_KEY } as Transfer;
      transfersRepo.findOne.mockResolvedValue(existing);
      const result = await service.createTransfer(TENANT_A, IDEM_KEY, dto);
      expect(result).toMatchObject({ transactionId: 'txn-1', status: 'PENDING', duplicate: true });
    });

    it('throws NotFoundException when investor not found in the tenant', async () => {
      transfersRepo.findOne.mockResolvedValue(null);
      investorsRepo.findOne.mockResolvedValue(null);
      await expect(service.createTransfer(TENANT_A, IDEM_KEY, dto)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws ConflictException when investor KYC is not approved', async () => {
      transfersRepo.findOne.mockResolvedValue(null);
      investorsRepo.findOne.mockResolvedValue({ id: INVESTOR_A, tenantId: TENANT_A, kycStatus: 'pending' } as Investor);
      await expect(service.createTransfer(TENANT_A, IDEM_KEY, dto)).rejects.toBeInstanceOf(ConflictException);
    });

    it('creates a transfer and returns 202-style payload for an approved investor', async () => {
      transfersRepo.findOne.mockResolvedValue(null);
      investorsRepo.findOne.mockResolvedValue({ id: INVESTOR_A, tenantId: TENANT_A, kycStatus: 'approved' } as Investor);
      const saved = { id: 'txn-new', status: 'PENDING', tenantId: TENANT_A, idempotencyKey: IDEM_KEY, asset: 'USDC', amount: '10', investorId: INVESTOR_A } as Transfer;
      transfersRepo.save.mockResolvedValue(saved);
      fireblocks.initiateTransfer.mockResolvedValue({ id: 'fb-123', status: 'PENDING' });

      const result = await service.createTransfer(TENANT_A, IDEM_KEY, dto);
      expect(result).toMatchObject({ transactionId: 'txn-new', status: 'PENDING' });
      expect(result.statusUrl).toContain('txn-new');
      expect(fireblocks.initiateTransfer).toHaveBeenCalledTimes(1);
    });
  });

  describe('getTransfer', () => {
    it('returns the transfer when it belongs to the requesting tenant', async () => {
      const transfer = { id: 'txn-1', tenantId: TENANT_A } as Transfer;
      transfersRepo.findOne.mockResolvedValue(transfer);
      await expect(service.getTransfer(TENANT_A, 'txn-1')).resolves.toBe(transfer);
    });

    it('throws NotFoundException when transfer belongs to a different tenant', async () => {
      // Tenant-scoped query returns nothing — does NOT reveal the resource exists.
      transfersRepo.findOne.mockResolvedValue(null);
      await expect(service.getTransfer('tenant-b', 'txn-1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});

