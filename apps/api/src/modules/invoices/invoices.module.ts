import { Module } from '@nestjs/common';
import { CertificatesModule } from '../certificates/certificates.module';
import { InvoicesController } from './invoices.controller';
import { InvoicesService } from './invoices.service';

@Module({ imports: [CertificatesModule], controllers: [InvoicesController], providers: [InvoicesService] })
export class InvoicesModule {}
