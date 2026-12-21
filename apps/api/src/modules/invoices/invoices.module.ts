import { Module } from '@nestjs/common';
import { CertificatesModule } from '../certificates/certificates.module';
import { ExtensionBillingController } from './extension-billing.controller';
import { ExtensionBillingService } from './extension-billing.service';
import { InvoicesController } from './invoices.controller';
import { InvoicesService } from './invoices.service';
import { TariffsService } from './tariffs.service';

@Module({ imports: [CertificatesModule], controllers: [InvoicesController, ExtensionBillingController], providers: [InvoicesService, ExtensionBillingService, TariffsService], exports: [InvoicesService] })
export class InvoicesModule {}
