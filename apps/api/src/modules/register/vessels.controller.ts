import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { RequirePermission } from '../../auth/access.decorators';
import { CurrentActor, type Actor } from '../../auth/actor';
import { assertInScheme } from '../../auth/scheme-access';
import { DatabaseService } from '../../database/database.service';
import { VESSEL_SELECT as VESSEL } from './register.service';


/** Read-only register, first slice. Step 4 adds companies, types and changes. */
@Controller()
export class VesselsController {
  constructor(private readonly database: DatabaseService) {}

  /** Ships (sea) or vessels (inland) of one workspace. The access guard checks `:scheme`. */
  @Get(':scheme/vessels')
  @RequirePermission('register.view')
  list(@Param('scheme') scheme: SchemeKey) {
    return this.database.db.vessel.findMany({ where: { scheme }, select: VESSEL, orderBy: { name: 'asc' } });
  }

  @Get('vessels/:id')
  @RequirePermission('register.view')
  async get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return assertInScheme(actor, await this.database.db.vessel.findUnique({ where: { id }, select: VESSEL }));
  }
}
