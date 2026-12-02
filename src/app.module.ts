import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/auth.module';
import { KycModule } from './kyc/kyc.module';
import { TenantsModule } from './tenants/tenants.module';
import { TransactionsModule } from './transactions/transactions.module';
import { ReconciliationModule } from './reconciliation/reconciliation.module';
import { HealthController } from './health.controller';
import { Investor } from './database/entities/investor.entity';
import { KycEvent } from './database/entities/kyc-event.entity';
import { Transfer } from './database/entities/transfer.entity';
import { Tenant } from './database/entities/tenant.entity';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    ScheduleModule.forRoot(),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get('DATABASE_HOST', 'localhost'),
        port: config.get<number>('DATABASE_PORT', 5432),
        username: config.get('DATABASE_USER', 'assessment1'),
        password: config.get('DATABASE_PASSWORD', 'assessment1_dev_password'),
        database: config.get('DATABASE_NAME', 'assessment1'),
        ssl: config.get('DATABASE_SSL') === 'true' ? { rejectUnauthorized: true } : false,
        entities: [Tenant, Investor, KycEvent, Transfer],
        synchronize: config.get('NODE_ENV') !== 'production',
        autoLoadEntities: true,
      }),
    }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get('REDIS_HOST', 'localhost'),
          port: config.get<number>('REDIS_PORT', 6379),
          password: config.get('REDIS_PASSWORD') || undefined,
        },
      }),
    }),
    AuthModule,
    KycModule,
    TenantsModule,
    TransactionsModule,
    ReconciliationModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
