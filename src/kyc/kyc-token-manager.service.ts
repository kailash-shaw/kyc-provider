import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

interface OAuthTokenResponse {
  access_token: string;
  token_type: 'Bearer' | string;
  expires_in: number;
}

@Injectable()
export class KycTokenManager {
  private readonly logger = new Logger(KycTokenManager.name);
  private token?: string;
  private expiresAt = 0;
  private inFlight?: Promise<string>;

  constructor(private readonly config: ConfigService) {}

  async getAccessToken(): Promise<string> {
    if (this.token && Date.now() < this.expiresAt) return this.token;
    // Coalesce concurrent cache misses so 100 requests do not create 100 token calls.
    if (this.inFlight) return this.inFlight;

    this.inFlight = this.fetchToken();
    try {
      return await this.inFlight;
    } finally {
      this.inFlight = undefined;
    }
  }

  private async fetchToken(): Promise<string> {
    const tokenUrl = this.config.get<string>('KYC_TOKEN_URL');
    const clientId = this.config.get<string>('KYC_CLIENT_ID');
    const clientSecret = this.config.get<string>('KYC_CLIENT_SECRET');
    if (!tokenUrl || !clientId || !clientSecret) {
      throw new ServiceUnavailableException('KYC OAuth configuration is incomplete');
    }

    try {
      const response = await axios.post<OAuthTokenResponse>(
        tokenUrl,
        new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: clientId,
          client_secret: clientSecret,
        }),
        { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 10000 },
      );
      if (!response.data.access_token || response.data.expires_in <= 0) {
        throw new Error('OAuth provider returned an invalid token response');
      }

      const bufferSeconds = this.config.get<number>('KYC_TOKEN_REFRESH_BUFFER_SECONDS', 300);
      this.token = response.data.access_token;
      this.expiresAt = Date.now() + Math.max(1, response.data.expires_in - bufferSeconds) * 1000;
      return this.token;
    } catch (error) {
      // Keep the previous token only if it has not actually expired.
      if (this.token && Date.now() < this.expiresAt) return this.token;
      this.logger.error('Unable to obtain KYC access token');
      throw new ServiceUnavailableException('KYC provider authentication is temporarily unavailable');
    }
  }
}
