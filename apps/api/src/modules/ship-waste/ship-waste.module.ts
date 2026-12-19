import { Module } from '@nestjs/common';
import { ShipWasteController } from './ship-waste.controller';
import { ShipWasteService } from './ship-waste.service';

@Module({ controllers: [ShipWasteController], providers: [ShipWasteService] })
export class ShipWasteModule {}
