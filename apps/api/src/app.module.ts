import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env';
import { AuditsModule } from './modules/audits/audits.module';
import { AuditLogModule } from './audit-log/audit-log.module';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';
import { MailModule } from './mail/mail.module';
import { FilesModule } from './files/files.module';
import { HealthModule } from './modules/health/health.module';
import { MeModule } from './modules/me/me.module';
import { PortalModule } from './modules/portal/portal.module';
import { ApplicationsModule } from './modules/applications/applications.module';
import { CertificatesModule } from './modules/certificates/certificates.module';
import { GhgModule } from './modules/ghg/ghg.module';
import { IncentivesModule } from './modules/incentives/incentives.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { RegisterModule } from './modules/register/register.module';
import { ReportsModule } from './modules/reports/reports.module';
import { ShipWasteModule } from './modules/ship-waste/ship-waste.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Tests set their own settings; a developer's apps/api/.env must not leak into them.
      ignoreEnvFile: !!process.env.VITEST,
      validate: (raw) => ({ ...validateEnv(raw) }),
    }),
    DatabaseModule,
    AuthModule,
    AuditLogModule,
    MailModule,
    FilesModule,
    AuditsModule,
    HealthModule,
    MeModule,
    PortalModule,
    RegisterModule,
    ReportsModule,
    ApplicationsModule,
    CertificatesModule,
    GhgModule,
    IncentivesModule,
    InvoicesModule,
    ShipWasteModule,
    UsersModule,
  ],
})
export class AppModule {}
