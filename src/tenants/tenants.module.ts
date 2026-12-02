import { Module } from '@nestjs/common';
import { TenantIsolationGuard } from './tenant-isolation.guard';

@Module({ providers: [TenantIsolationGuard], exports: [TenantIsolationGuard] })
export class TenantsModule {}
