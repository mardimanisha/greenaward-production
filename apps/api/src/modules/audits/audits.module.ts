import { Module } from '@nestjs/common';
import { AuditsController, BankController } from './audits.controller';
import { AuditsService } from './audits.service';

@Module({ controllers: [BankController, AuditsController], providers: [AuditsService], exports: [AuditsService] })
export class AuditsModule {}
