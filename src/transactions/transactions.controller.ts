import {
  Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, Req, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JwtClaims } from '../auth/auth.types';
import { TenantIsolationGuard } from '../tenants/tenant-isolation.guard';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { TransactionsService } from './transactions.service';

@ApiTags('transactions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantIsolationGuard)
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  @Post('transfer')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'Client-supplied idempotency key; must be unique per tenant per transfer intent' })
  @ApiOperation({ summary: 'Initiate a transfer; returns 202 because provider settlement is asynchronous' })
  @ApiResponse({ status: 202, description: 'Transfer accepted. Poll the statusUrl for the final settlement status.' })
  @ApiResponse({ status: 400, description: 'Validation error or investor KYC not approved' })
  @ApiResponse({ status: 401, description: 'Missing or invalid bearer token' })
  @ApiResponse({ status: 403, description: 'Cross-tenant access denied' })
  @ApiResponse({ status: 404, description: 'Investor not found in the authenticated tenant' })
  create(
    @Req() req: Request & { user: JwtClaims },
    @Headers('idempotency-key') key: string,
    @Body() dto: CreateTransferDto,
  ) {
    const effectiveDto: CreateTransferDto = {
      ...dto,
      investorId: dto.investorId || req.user.investor_id,
    };
    return this.transactions.createTransfer(req.user.tenant_id, key, effectiveDto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get the current status of a transfer by its internal ID' })
  @ApiResponse({ status: 200, description: 'Transfer found; check the status field for PENDING/COMPLETED/FAILED/BLOCKED' })
  @ApiResponse({ status: 404, description: 'Transfer not found in the authenticated tenant' })
  getOne(@Req() req: Request & { user: JwtClaims }, @Param('id') id: string) {
    return this.transactions.getTransfer(req.user.tenant_id, id);
  }
}
