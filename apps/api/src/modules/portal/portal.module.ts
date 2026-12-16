import { Module } from '@nestjs/common';
import { PortalController } from './portal.controller';
import { ClientAccounts } from './client-accounts';
import { PortalService } from './portal.service';

@Module({ controllers: [PortalController], providers: [PortalService, ClientAccounts] })
export class PortalModule {}
