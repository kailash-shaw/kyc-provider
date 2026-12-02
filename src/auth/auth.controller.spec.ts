import { JwtService } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { Tenant } from '../database/entities/tenant.entity';
import { Investor } from '../database/entities/investor.entity';

describe('AuthController', () => {
  let controller: AuthController;
  let jwtService: jest.Mocked<JwtService>;
  let tenantRepo: jest.Mocked<any>;
  let investorRepo: jest.Mocked<any>;

  beforeEach(() => {
    jwtService = {
      sign: jest.fn().mockReturnValue('mocked.jwt.token'),
    } as unknown as jest.Mocked<JwtService>;

    tenantRepo = {
      upsert: jest.fn().mockResolvedValue(undefined),
    };

    investorRepo = {
      upsert: jest.fn().mockResolvedValue(undefined),
    };

    controller = new AuthController(jwtService, tenantRepo, investorRepo);
  });

  it('generates dynamic UUIDs when no tenantId or investorId are provided', async () => {
    const result = await controller.issueDevToken();

    expect(result.access_token).toBe('mocked.jwt.token');
    expect(result.token_type).toBe('Bearer');
    expect(result.tenantId).toBeDefined();
    expect(result.investorId).toBeDefined();
    // UUID v4 regex
    expect(result.tenantId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(result.investorId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);

    expect(tenantRepo.upsert).toHaveBeenCalledWith(
      [{ id: result.tenantId, name: expect.stringContaining('Dynamic Tenant') }],
      ['id'],
    );
    expect(investorRepo.upsert).toHaveBeenCalledWith(
      [{
        id: result.investorId,
        tenantId: result.tenantId,
        fullName: expect.stringContaining('Dynamic Investor'),
        kycStatus: 'approved',
      }],
      ['id'],
    );
  });

  it('uses custom tenantId and investorId when provided in the query', async () => {
    const customTenant = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const customInvestor = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    const result = await controller.issueDevToken(customTenant, customInvestor);

    expect(result.tenantId).toBe(customTenant);
    expect(result.investorId).toBe(customInvestor);
    expect(jwtService.sign).toHaveBeenCalledWith({
      sub: customInvestor,
      tenant_id: customTenant,
      investor_id: customInvestor,
    });
  });

  it('succeeds gracefully if database upsert throws', async () => {
    tenantRepo.upsert.mockRejectedValue(new Error('DB unreachable'));
    const result = await controller.issueDevToken();
    expect(result.access_token).toBe('mocked.jwt.token');
  });
});

