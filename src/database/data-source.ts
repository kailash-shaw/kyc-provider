import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { Tenant } from './entities/tenant.entity';
import { Investor } from './entities/investor.entity';
import { KycEvent } from './entities/kyc-event.entity';
import { Transfer } from './entities/transfer.entity';

export default new DataSource({
  type: 'postgres',
  host: process.env.DATABASE_HOST ?? 'localhost',
  port: Number(process.env.DATABASE_PORT ?? 5432),
  username: process.env.DATABASE_USER ?? 'assessment1',
  password: process.env.DATABASE_PASSWORD ?? 'assessment1_dev_password',
  database: process.env.DATABASE_NAME ?? 'assessment1',
  entities: [Tenant, Investor, KycEvent, Transfer],
  migrations: ['src/database/migrations/*.ts'],
});
