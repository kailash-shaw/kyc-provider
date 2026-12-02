import {
  CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtClaims } from '../auth/auth.types';

/**
 * Enforces tenant scope at the HTTP boundary. Services must still scope every
 * resource lookup/update by BOTH resource id and authenticated tenant id.
 */
@Injectable()
export class TenantIsolationGuard implements CanActivate {
  private readonly logger = new Logger(TenantIsolationGuard.name);

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request & { user?: JwtClaims }>();
    const user = request.user;
    if (!user) throw new ForbiddenException('Tenant context is unavailable');

    // Never trust tenantId supplied in query/body/headers. The signed JWT is authoritative.
    const suppliedTenant = request.params.tenantId
      ?? (request.query.tenantId as string | undefined)
      ?? (request.body?.tenantId as string | undefined);

    if (suppliedTenant && suppliedTenant !== user.tenant_id) {
      this.logger.warn(`Cross-tenant request blocked: actor=${user.investor_id} tenant=${user.tenant_id}`);
      throw new ForbiddenException({
        code: 'CROSS_TENANT_ACCESS_DENIED',
        message: 'You are not authorized to access this resource',
      });
    }
    return true;
  }
}
