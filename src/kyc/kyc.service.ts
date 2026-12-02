import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import axios from 'axios';
import { Investor } from '../database/entities/investor.entity';
import { KycTokenManager } from './kyc-token-manager.service';
import { KycRetryService } from './kyc-retry.service';

@Injectable()
export class KycService {
  constructor(
    @InjectRepository(Investor) private readonly investors: Repository<Investor>,
    private readonly tokenManager: KycTokenManager,
    private readonly retry: KycRetryService,
    private readonly config: ConfigService,
  ) {}

  async getProviderInvestor(investorId: string): Promise<unknown> {
    if (this.config.get('KYC_MODE', 'mock') === 'mock') {
      return { investor_id: investorId, provider: 'mock-kyc', status: 'pending' };
    }
    const baseUrl = this.config.get<string>('KYC_BASE_URL');
    return this.retry.execute(async () => {
      const token = await this.tokenManager.getAccessToken();
      const response = await axios.get(`${baseUrl}/api/investors/${investorId}`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 10000,
      });
      return response.data;
    });
  }

  async updateInvestorStatus(investorId: string, status: 'approved' | 'rejected' | 'pending') {
    const investor = await this.investors.findOne({ where: { id: investorId } });
    if (!investor) throw new NotFoundException('Investor not found');
    investor.kycStatus = status;
    return this.investors.save(investor);
  }
}
