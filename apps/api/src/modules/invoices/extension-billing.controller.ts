import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { RequirePermission } from '../../auth/access.decorators';
import { CurrentActor, type Actor } from '../../auth/actor';
import { InvoiceExtensionDto, NoChargeDto } from './extension-billing.dto';
import { ExtensionBillingService } from './extension-billing.service';

/** What Finance does with a certificate extension. `:id` is the id of the certificate's Extension event. */
@Controller('certificate-extensions/:id')
export class ExtensionBillingController {
  constructor(private readonly billing: ExtensionBillingService) {}

  @Post('invoice') @RequirePermission('invoices.manage')
  invoice(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: InvoiceExtensionDto) { return this.billing.invoice(a, id, dto.net); }

  @Post('no-charge') @RequirePermission('invoices.manage')
  noCharge(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoChargeDto) { return this.billing.noCharge(a, id, dto.note); }
}
