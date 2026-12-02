import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { Tenant } from './entities/tenant.entity';
import { Investor } from './entities/investor.entity';

async function seed() {
  const ds = new DataSource({
    type: 'postgres',
    host: process.env.DATABASE_HOST ?? 'localhost',
    port: Number(process.env.DATABASE_PORT ?? 5432),
    username: process.env.DATABASE_USER ?? 'assessment1',
    password: process.env.DATABASE_PASSWORD ?? 'assessment1_dev_password',
    database: process.env.DATABASE_NAME ?? 'assessment1',
    entities: [Tenant, Investor],
    synchronize: true,
  });
  await ds.initialize();
  const tenants = ds.getRepository(Tenant);
  const investors = ds.getRepository(Investor);
  const tenantA = '11111111-1111-4111-8111-111111111111';
  const investorA = '22222222-2222-4222-8222-222222222222';
  const tenantB = '33333333-3333-4333-8333-333333333333';
  const investorB = '44444444-4444-4444-8444-444444444444';

  await tenants.upsert([{ id: tenantA, name: 'Tenant A' }, { id: tenantB, name: 'Tenant B' }], ['id']);
  await investors.upsert([
    { id: investorA, tenantId: tenantA, fullName: 'Demo Investor A', kycStatus: 'approved' },
    { id: investorB, tenantId: tenantB, fullName: 'Demo Investor B', kycStatus: 'approved' },
  ], ['id']);
  await ds.destroy();
  console.log('Seed data created.');
}
seed().catch(error => { console.error(error); process.exit(1); });
