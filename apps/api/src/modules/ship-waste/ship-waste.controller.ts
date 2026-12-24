import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, Res, StreamableFile } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { RequirePermission } from '../../auth/access.decorators';
import { CurrentActor, type Actor } from '../../auth/actor';
import { PlanWasteDto, StartWasteDto, VerifyWasteDto, WasteClientDto, WasteNoteDto } from './ship-waste.dto';
import { ShipWasteService } from './ship-waste.service';

/** The one part of the Express response used here. */
type Response = { set(headers: Record<string, string>): unknown };

/** The Ship Waste module. Seagoing only; `:scheme` keeps the workspace check of the access guard, the service checks the rest. */
@Controller()
export class ShipWasteController {
  constructor(private readonly waste: ShipWasteService) {}

  @Get(':scheme/ship-waste') @RequirePermission('register.view')
  list(@Param('scheme') scheme: SchemeKey) {
    if (scheme !== 'sea') throw new NotFoundException();
    return this.waste.list();
  }

  /** Starts a verification: for a certified ship, or by the surveyor for the ship of their own survey. Other ships come in through their application. */
  @Post(':scheme/ship-waste') @RequirePermission('applications.decide', 'audits.fillOwn', 'audits.fillAny')
  start(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Body() dto: StartWasteDto) {
    if (scheme !== 'sea') throw new NotFoundException();
    return this.waste.start(a, dto.vesselId);
  }

  @Post('ship-waste/:id/plan') @RequirePermission('applications.decide')
  plan(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PlanWasteDto) { return this.waste.plan(a, id, dto); }

  /** Surveyors only for the ships assigned to them (checked in the service). */
  @Post('ship-waste/:id/verify') @RequirePermission('audits.fillOwn', 'audits.fillAny', 'applications.decide')
  verify(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VerifyWasteDto) { return this.waste.verify(a, id, dto); }

  @Post('ship-waste/:id/assess') @RequirePermission('applications.decide')
  assess(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.waste.assess(a, id); }

  @Post('ship-waste/:id/return') @RequirePermission('applications.decide')
  sendBack(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: WasteNoteDto) { return this.waste.sendBack(a, id, dto.note); }

  @Post('ship-waste/:id/approve') @RequirePermission('audits.review')
  approve(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.waste.approve(a, id); }

  /** Issues the report and emails it to the client. */
  @Post('ship-waste/:id/issue') @RequirePermission('audits.review')
  issue(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.waste.issue(a, id); }

  @Post('ship-waste/:id/client') @RequirePermission('applications.decide')
  client(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: WasteClientDto) { return this.waste.client(a, id, dto.agrees); }

  @Post('ship-waste/:id/publish') @RequirePermission('applications.decide')
  publish(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.waste.publish(a, id); }

  @Post('ship-waste/:id/close') @RequirePermission('applications.decide')
  close(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: WasteNoteDto) { return this.waste.close(a, id, dto.note); }

  @Get('ship-waste/:id/report') @RequirePermission('register.view')
  async report(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.waste.report(a, id);
    res.set({
      'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${f.filename}"`,
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(f.content);
  }
}
