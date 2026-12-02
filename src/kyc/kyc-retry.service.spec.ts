import { ConfigService } from '@nestjs/config';
import { KycRetryService, KycRetriesExhaustedError } from './kyc-retry.service';

/** Build a plain-object Axios error that axios.isAxiosError() will recognise. */
function makeAxiosError(status: number, retryAfter?: string) {
  const err: any = new Error(`HTTP ${status}`);
  err.isAxiosError = true;
  err.response = { status, headers: retryAfter ? { 'retry-after': retryAfter } : {} };
  return err;
}

describe('KycRetryService', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  async function runWithFakeTimers<T>(fn: () => Promise<T>): Promise<T> {
    // Start the promise, then advance all timers until it settles.
    const p = fn();
    // Catch early to prevent unhandled rejection during timer draining.
    const caught = p.catch(() => {/* will rethrow below */});
    await jest.runAllTimersAsync();
    return p;
  }

  it('surfaces a typed error after configured retries are exhausted', async () => {
    const config = { get: (_key: string, fallback: number) => fallback } as unknown as ConfigService;
    const service = new KycRetryService(config);
    const operation = jest.fn().mockRejectedValue(makeAxiosError(429));

    await expect(runWithFakeTimers(() => service.execute(operation)))
      .rejects.toBeInstanceOf(KycRetriesExhaustedError);
    expect(operation).toHaveBeenCalledTimes(5); // 1 initial + 4 retries (KYC_MAX_RETRIES default = 4)
  });

  it('exhausted error records the correct attempt count and status', async () => {
    const config = { get: (_key: string, fallback: number) => fallback } as unknown as ConfigService;
    const service = new KycRetryService(config);
    const operation = jest.fn().mockRejectedValue(makeAxiosError(429));

    const error = await runWithFakeTimers(() => service.execute(operation)).catch(e => e);
    expect(error).toBeInstanceOf(KycRetriesExhaustedError);
    expect((error as KycRetriesExhaustedError).attempts).toBe(5);
    expect((error as KycRetriesExhaustedError).lastStatus).toBe(429);
  });

  it('does not retry non-retryable 4xx errors and fails on first attempt', async () => {
    const config = { get: (_key: string, fallback: number) => fallback } as unknown as ConfigService;
    const service = new KycRetryService(config);
    const operation = jest.fn().mockRejectedValue(makeAxiosError(400));

    const error = await runWithFakeTimers(() => service.execute(operation)).catch(e => e);
    expect(error).toBeInstanceOf(KycRetriesExhaustedError);
    // Should fail on first attempt without retrying.
    expect(operation).toHaveBeenCalledTimes(1);
    expect((error as KycRetriesExhaustedError).attempts).toBe(1);
  });
});
