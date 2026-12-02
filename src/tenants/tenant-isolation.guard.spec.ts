import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { TenantIsolationGuard } from './tenant-isolation.guard';

describe('TenantIsolationGuard', () => {
  const guard = new TenantIsolationGuard();
  const context = (request: any) => ({
    switchToHttp: () => ({ getRequest: () => request }),
  }) as ExecutionContext;

  it('blocks a tenant override supplied in request body', () => {
    const request = { user: { tenant_id: 'tenant-a', investor_id: 'i1' }, body: { tenantId: 'tenant-b' }, params: {}, query: {} };
    expect(() => guard.canActivate(context(request))).toThrow(ForbiddenException);
  });

  it('blocks a tenant override supplied in query string', () => {
    const request = { user: { tenant_id: 'tenant-a', investor_id: 'i1' }, body: {}, params: {}, query: { tenantId: 'tenant-c' } };
    expect(() => guard.canActivate(context(request))).toThrow(ForbiddenException);
  });

  it('blocks a tenant override supplied in route params', () => {
    const request = { user: { tenant_id: 'tenant-a', investor_id: 'i1' }, body: {}, params: { tenantId: 'tenant-d' }, query: {} };
    expect(() => guard.canActivate(context(request))).toThrow(ForbiddenException);
  });

  it('allows a request without client-supplied tenant override', () => {
    const request = { user: { tenant_id: 'tenant-a', investor_id: 'i1' }, body: {}, params: {}, query: {} };
    expect(guard.canActivate(context(request))).toBe(true);
  });

  it('allows a request where client tenantId matches the JWT tenant (benign re-statement)', () => {
    // Some clients include the same tenant ID they authenticated with; this is harmless.
    const request = { user: { tenant_id: 'tenant-a', investor_id: 'i1' }, body: { tenantId: 'tenant-a' }, params: {}, query: {} };
    expect(guard.canActivate(context(request))).toBe(true);
  });

  it('throws ForbiddenException when no authenticated user is present', () => {
    const request = { body: {}, params: {}, query: {} };
    expect(() => guard.canActivate(context(request))).toThrow(ForbiddenException);
  });

  it('blocked response includes the CROSS_TENANT_ACCESS_DENIED code', () => {
    const request = { user: { tenant_id: 'tenant-a', investor_id: 'i1' }, body: { tenantId: 'tenant-b' }, params: {}, query: {} };
    try {
      guard.canActivate(context(request));
      fail('Expected ForbiddenException');
    } catch (e) {
      expect(e).toBeInstanceOf(ForbiddenException);
      const response = (e as ForbiddenException).getResponse() as any;
      expect(response.code).toBe('CROSS_TENANT_ACCESS_DENIED');
    }
  });
});
