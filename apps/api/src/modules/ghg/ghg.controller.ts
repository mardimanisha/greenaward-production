import { Body, Controller, Get, NotFoundException, Param, ParseIntPipe, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { RequirePermission } from '../../auth/access.decorators';
import { CurrentActor, type Actor } from '../../auth/actor';
import { GhgActionDto, GhgSettingsDto } from './ghg.dto';
import { GhgService } from './ghg.service';

/** The yearly GHG label follow-up. Seagoing only, and only for the staff who follow it up: owners share this data in confidence. */
@Controller()
export class GhgController {
  constructor(private readonly ghg: GhgService) {}

  @Get(':scheme/ghg') @RequirePermission('certificates.ghg')
  list(@Param('scheme') scheme: SchemeKey) {
    if (scheme !== 'sea') throw new NotFoundException();
    return this.ghg.list();
  }

  /** The share from which a ship gets CO2 Level 2. Labels that were already given stay as they are. */
  @Put(':scheme/ghg/settings') @RequirePermission('certificates.ghg')
  settings(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Body() dto: GhgSettingsDto) {
    if (scheme !== 'sea') throw new NotFoundException();
    return this.ghg.settings(a, dto.level2From);
  }

  @Post('vessels/:id/ghg/:year') @RequirePermission('certificates.ghg')
  act(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Param('year', ParseIntPipe) year: number, @Body() dto: GhgActionDto) { return this.ghg.act(a, id, year, dto); }
}
