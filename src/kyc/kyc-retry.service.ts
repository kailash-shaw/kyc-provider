import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosError } from 'axios';

export class KycRetriesExhaustedError extends Error {
  readonly name = 'KycRetriesExhaustedError';
  constructor(public readonly attempts: number, public readonly lastStatus?: number) {
    super(`KYC request failed after ${attempts} attempts`);
  }
}

@Injectable()
export class KycRetryService {
  constructor(private readonly config: ConfigService) {}

  async execute<T>(operation: () => Promise<T>): Promise<T> {
    const maxRetries = this.config.get<number>('KYC_MAX_RETRIES', 4);

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error) {
        const status = axios.isAxiosError(error) ? (error as AxiosError).response?.status : undefined;
        // Requirement explicitly calls out 429. Retry transient 5xx/network failures too.
        // Non-retryable errors (4xx other than 429, non-Axios) are rethrown immediately.
        const retryable = status === 429 || (status !== undefined && status >= 500) ||
          (axios.isAxiosError(error) && !error.response);

        if (!retryable) {
          // Wrap in typed error so callers always get KycRetriesExhaustedError for HTTP failures,
          // but rethrow non-Axios errors (programmer errors, etc.) as-is.
          if (axios.isAxiosError(error)) {
            throw new KycRetriesExhaustedError(attempt + 1, status);
          }
          throw error;
        }

        if (attempt === maxRetries) {
          throw new KycRetriesExhaustedError(attempt + 1, status);
        }

        const retryAfter = axios.isAxiosError(error)
          ? Number(error.response?.headers?.['retry-after'])
          : NaN;
        const exponentialMs = Math.min(30000, 500 * 2 ** attempt);
        const jitterMs = Math.floor(Math.random() * 200);
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : exponentialMs + jitterMs;
        await new Promise(resolve => setTimeout(resolve, waitMs));
      }
    }
    throw new KycRetriesExhaustedError(maxRetries + 1);
  }
}
