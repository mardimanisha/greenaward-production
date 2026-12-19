import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { RequirePermission } from '../../auth/access.decorators';
import { CurrentActor, type Actor } from '../../auth/actor';
import { RaiseInvoiceDto } from './invoices.dto';
import { InvoicesService } from './invoices.service';
import { UpdateTariffsDto } from './tariffs.dto';
import { TariffsService } from './tariffs.service';

@Controller()
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService, private readonly tariffs: TariffsService) {}

  @Get(':scheme/invoices') @RequirePermission('invoices.view')
  list(@Param('scheme') scheme: SchemeKey) { return this.invoices.list(scheme); }

  @Get(':scheme/tariffs') @RequirePermission('invoices.view')
  listTariffs(@Param('scheme') scheme: SchemeKey) { return this.tariffs.list(scheme); }

  @Put(':scheme/tariffs') @RequirePermission('tariffs.manage')
  updateTariffs(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Body() dto: UpdateTariffsDto) { return this.tariffs.update(a, scheme, dto); }

  @Post(':scheme/invoices') @RequirePermission('invoices.manage')
  raise(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Body() dto: RaiseInvoiceDto) { return this.invoices.raise(a, scheme, dto); }

  @Post(':scheme/invoices/export') @RequirePermission('invoices.manage')
  exportBatch(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey) { return this.invoices.exportBatch(a, scheme); }

  @Post('invoices/:id/pay') @RequirePermission('invoices.manage')
  pay(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.invoices.pay(a, id); }

  @Post('invoices/:id/remind') @RequirePermission('invoices.manage')
  remind(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.invoices.remind(a, id); }
}
