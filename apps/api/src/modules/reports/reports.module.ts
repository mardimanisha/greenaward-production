import { Module } from '@nestjs/common';
import { AuditsModule } from '../audits/audits.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({ imports: [AuditsModule], controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
