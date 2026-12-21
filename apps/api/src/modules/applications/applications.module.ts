import { Module } from '@nestjs/common';
import { InvoicesModule } from '../invoices/invoices.module';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';

@Module({ imports: [InvoicesModule], controllers: [ApplicationsController], providers: [ApplicationsService] })
export class ApplicationsModule {}
