import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { RequirePermission } from '../../auth/access.decorators';
import { CurrentActor, type Actor } from '../../auth/actor';
import { AssignChecklistDto, CalendarQueryDto, CloseFindingDto, MoveChecklistStartDto, PlanAuditDto, PublishChecklistDto, RaiseFindingDto, RescheduleAuditDto, ReturnAuditDto, SaveAnswersDto, SaveDocumentsDto, SaveEnginesDto, SetFindingDto } from './audits.dto';
import { AuditsService } from './audits.service';

/** Question bank, checklists and assignment matrix (read). Changes to them come with the builder (next step). */
@Controller(':scheme')
export class BankController {
  constructor(private readonly audits: AuditsService) {}

  @Get('bank') @RequirePermission('checklists.manage', 'library.view', 'audits.fillOwn', 'audits.fillAny', 'audits.plan', 'audits.viewAll')
  bank(@Param('scheme') scheme: SchemeKey) { return this.audits.bank(scheme); }

  @Get('checklists') @RequirePermission('checklists.manage', 'library.view', 'audits.fillOwn', 'audits.fillAny', 'audits.plan', 'audits.viewAll')
  checklists(@Param('scheme') scheme: SchemeKey) { return this.audits.checklists(scheme); }

  /** Who can be given an audit (for the planning screen). */
  @Get('auditors') @RequirePermission('audits.plan', 'planning.own')
  auditors(@Param('scheme') scheme: SchemeKey) { return this.audits.auditors(scheme); }

  @Get('matrix') @RequirePermission('checklists.manage', 'audits.plan', 'audits.viewAll')
  matrix(@Param('scheme') scheme: SchemeKey) { return this.audits.matrix(scheme); }

  /** The builder: publishes a checklist and puts it into the matrix cells it covers. */
  @Post('checklists') @RequirePermission('checklists.manage')
  publish(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Body() dto: PublishChecklistDto) { return this.audits.publishChecklist(a, scheme, dto); }

  /** Moves the date a version starts, or calls it off. */
  @Put('checklists/:id/start') @RequirePermission('checklists.manage')
  moveStart(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveChecklistStartDto) { return this.audits.moveChecklistStart(a, scheme, id, dto); }

  /** Deletes a checklist with all its versions: out of use, kept with its history and for the audits that use it. */
  @Delete('checklists/:id') @RequirePermission('checklists.manage')
  retire(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Param('id', ParseUUIDPipe) id: string) { return this.audits.retireChecklist(a, scheme, id); }

  /** The matrix: sets or empties one cell. */
  @Put('matrix') @RequirePermission('checklists.manage')
  assign(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Body() dto: AssignChecklistDto) { return this.audits.assignChecklist(a, scheme, dto); }
}

const SEE = ['audits.viewAll', 'audits.fillOwn', 'audits.fillAny'] as const;
const FILL = ['audits.fillOwn', 'audits.fillAny'] as const;

@Controller()
export class AuditsController {
  constructor(private readonly audits: AuditsService) {}

  @Get(':scheme/audits') @RequirePermission(...SEE)
  list(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey) { return this.audits.list(a, scheme); }

  /** Who attends which ship, for everyone who does or plans audits: no answers, scores or findings. */
  @Get(':scheme/calendar') @RequirePermission(...SEE)
  calendar(@Param('scheme') scheme: SchemeKey, @Query() q: CalendarQueryDto) { return this.audits.calendar(scheme, q.from, q.to); }

  @Post(':scheme/audits') @RequirePermission('audits.plan')
  plan(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Body() dto: PlanAuditDto) { return this.audits.plan(a, scheme, dto); }

  @Get('audits/:id') @RequirePermission(...SEE)
  get(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.audits.get(a, id); }

  @Patch('audits/:id') @RequirePermission('audits.plan')
  reschedule(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RescheduleAuditDto) { return this.audits.reschedule(a, id, dto); }

  @Put('audits/:id/answers') @RequirePermission(...FILL)
  answers(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveAnswersDto) { return this.audits.saveAnswers(a, id, dto); }

  @Put('audits/:id/engines') @RequirePermission(...FILL)
  engines(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveEnginesDto) { return this.audits.saveEngines(a, id, dto); }

  /** Marks the agenda, note, report or letter as done, and keeps the staff notes. Also possible after approval. */
  @Put('audits/:id/documents') @RequirePermission(...FILL, 'audits.plan', 'certificates.issue')
  documents(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveDocumentsDto) { return this.audits.saveDocuments(a, id, dto); }

  /** The audit moves from planned to in progress when the person doing it chooses to start. */
  @Post('audits/:id/start') @HttpCode(200) @RequirePermission(...FILL)
  start(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.audits.start(a, id); }

  @Post('audits/:id/submit') @HttpCode(200) @RequirePermission(...FILL)
  submit(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.audits.submit(a, id); }

  @Post('audits/:id/approve') @HttpCode(200) @RequirePermission('audits.review')
  approve(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.audits.approve(a, id); }

  @Post('audits/:id/return') @HttpCode(200) @RequirePermission('audits.review')
  returnAudit(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReturnAuditDto) { return this.audits.returnToAuditor(a, id, dto); }

  @Get(':scheme/findings') @RequirePermission('findings.view')
  findings(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey) { return this.audits.findings(a, scheme); }

  @Post('audits/:id/findings') @RequirePermission(...FILL)
  raise(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RaiseFindingDto) { return this.audits.raiseFinding(a, id, dto); }

  /** The sheet's "Raise finding" button for one question: severity sets it, null withdraws it. */
  @Put('audits/:id/findings/:question') @RequirePermission(...FILL, 'audits.review')
  setFinding(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Param('question') question: string, @Body() dto: SetFindingDto) { return this.audits.setQuestionFinding(a, id, question, dto); }

  @Post('findings/:id/close') @HttpCode(200) @RequirePermission('audits.review')
  close(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CloseFindingDto) { return this.audits.closeFinding(a, id, dto); }
}
