import { Module } from '@nestjs/common';
import { GhgController } from './ghg.controller';
import { GhgService } from './ghg.service';

@Module({ controllers: [GhgController], providers: [GhgService] })
export class GhgModule {}
