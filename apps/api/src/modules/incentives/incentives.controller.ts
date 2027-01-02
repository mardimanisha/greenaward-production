import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { RequirePermission } from '../../auth/access.decorators';
import { CurrentActor, type Actor } from '../../auth/actor';
import { IncentiveProviderDto, UpdateIncentiveProviderDto } from './incentives.dto';
import { IncentivesService } from './incentives.service';

/** Who may see certificates sees the list; who records the monthly certificate changes as sent keeps it. */
@Controller()
export class IncentivesController {
  constructor(private readonly incentives: IncentivesService) {}

  @Get(':scheme/incentive-providers') @RequirePermission('certificates.view')
  list(@Param('scheme') scheme: SchemeKey) { return this.incentives.list(scheme); }

  @Post(':scheme/incentive-providers') @RequirePermission('certificates.issue', 'invoices.manage')
  add(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Body() dto: IncentiveProviderDto) { return this.incentives.add(a, scheme, dto); }

  @Put('incentive-providers/:id') @RequirePermission('certificates.issue', 'invoices.manage')
  change(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateIncentiveProviderDto) { return this.incentives.change(a, id, dto); }
}
