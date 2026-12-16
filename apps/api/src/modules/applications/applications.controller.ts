import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { RequirePermission } from '../../auth/access.decorators';
import { CurrentActor, type Actor } from '../../auth/actor';
import { DecideDto } from './applications.dto';
import { ApplicationsService } from './applications.service';

/** Applications waiting for Green Award. */
@Controller()
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Get(':scheme/applications') @RequirePermission('applications.view')
  list(@Param('scheme') scheme: SchemeKey) { return this.applications.list(scheme); }

  @Post('applications/:id/decision') @RequirePermission('applications.decide')
  decide(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideDto) { return this.applications.decide(a, id, dto); }
}
