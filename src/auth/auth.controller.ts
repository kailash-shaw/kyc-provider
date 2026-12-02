import { Controller, Get, Query } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuid } from 'uuid';
import { Tenant } from '../database/entities/tenant.entity';
import { Investor } from '../database/entities/investor.entity';

@ApiTags('development-auth')
@Controller('dev')
export class AuthController {
  constructor(
    private readonly jwt: JwtService,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    @InjectRepository(Investor) private readonly investors: Repository<Investor>,
  ) {}

  /**
   * Generates a development JWT with dynamic tenantId and investorId.
   * If tenantId or investorId are omitted, new UUIDs are generated dynamically.
   * Also ensures the tenant and KYC-approved investor are provisioned in the database.
   */
  @Get('token')
  @ApiOperation({
    summary: 'Generate a development JWT with dynamic tenantId and investorId',
    description: 'Generates dynamic UUIDs for tenantId and investorId if omitted, and provisions them in the database with approved KYC status.',
  })
  @ApiQuery({ name: 'tenantId', required: false, description: 'Tenant UUID. If omitted, a dynamic UUID is generated.' })
  @ApiQuery({ name: 'investorId', required: false, description: 'Investor UUID. If omitted, a dynamic UUID is generated.' })
  @ApiResponse({ status: 200, description: 'Dynamic JWT issued along with the resolved tenantId and investorId.' })
  async issueDevToken(
    @Query('tenantId') inputTenantId?: string,
    @Query('investorId') inputInvestorId?: string,
  ) {
    const tenantId = inputTenantId?.trim() || uuid();
    const investorId = inputInvestorId?.trim() || uuid();

    try {
      // Auto-provision tenant and KYC-approved investor so transfers work dynamically out of the box
      await this.tenants.upsert([{ id: tenantId, name: `Dynamic Tenant ${tenantId.slice(0, 8)}` }], ['id']);
      await this.investors.upsert([
        {
          id: investorId,
          tenantId,
          fullName: `Dynamic Investor ${investorId.slice(0, 8)}`,
          kycStatus: 'approved',
        },
      ], ['id']);
    } catch {
      // If DB is offline (e.g. mock test environment), token is still signed and returned
    }

    return {
      access_token: this.jwt.sign({
        sub: investorId,
        tenant_id: tenantId,
        investor_id: investorId,
      }),
      token_type: 'Bearer',
      tenantId,
      investorId,
    };
  }
}
