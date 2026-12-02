import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { KycTokenManager } from './kyc-token-manager.service';

jest.mock('axios');
const mockAxios = axios as jest.Mocked<typeof axios>;

describe('KycTokenManager', () => {
  let manager: KycTokenManager;
  let config: jest.Mocked<ConfigService>;

  beforeEach(() => {
    config = {
      get: jest.fn((key: string, def?: unknown) => {
        const values: Record<string, unknown> = {
          KYC_TOKEN_URL: 'https://example.com/token',
          KYC_CLIENT_ID: 'client-id',
          KYC_CLIENT_SECRET: 'client-secret',
          KYC_TOKEN_REFRESH_BUFFER_SECONDS: 300,
        };
        return values[key] ?? def;
      }),
    } as unknown as jest.Mocked<ConfigService>;
    manager = new KycTokenManager(config);
  });

  afterEach(() => jest.clearAllMocks());

  it('fetches and returns a new access token', async () => {
    mockAxios.post = jest.fn().mockResolvedValue({
      data: { access_token: 'token-abc', token_type: 'Bearer', expires_in: 3600 },
    });
    const token = await manager.getAccessToken();
    expect(token).toBe('token-abc');
    expect(mockAxios.post).toHaveBeenCalledTimes(1);
  });

  it('returns the cached token on the second call without re-fetching', async () => {
    mockAxios.post = jest.fn().mockResolvedValue({
      data: { access_token: 'cached-token', token_type: 'Bearer', expires_in: 3600 },
    });
    await manager.getAccessToken();
    await manager.getAccessToken();
    expect(mockAxios.post).toHaveBeenCalledTimes(1);
  });

  it('coalesces concurrent cache misses into a single token request', async () => {
    mockAxios.post = jest.fn().mockResolvedValue({
      data: { access_token: 'shared-token', token_type: 'Bearer', expires_in: 3600 },
    });
    const [t1, t2, t3] = await Promise.all([
      manager.getAccessToken(),
      manager.getAccessToken(),
      manager.getAccessToken(),
    ]);
    expect(t1).toBe('shared-token');
    expect(t2).toBe('shared-token');
    expect(t3).toBe('shared-token');
    expect(mockAxios.post).toHaveBeenCalledTimes(1);
  });

  it('throws ServiceUnavailableException when OAuth configuration is incomplete', async () => {
    config.get = jest.fn().mockReturnValue(undefined);
    await expect(manager.getAccessToken()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('throws ServiceUnavailableException when provider returns an invalid token response', async () => {
    mockAxios.post = jest.fn().mockResolvedValue({
      data: { access_token: '', token_type: 'Bearer', expires_in: 3600 },
    });
    await expect(manager.getAccessToken()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

