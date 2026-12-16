import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Res, StreamableFile } from '@nestjs/common';
import { RequirePermission } from '../../auth/access.decorators';
import { CurrentActor, type Actor } from '../../auth/actor';
import { ShareDto } from './reports.dto';
import { ReportsService } from './reports.service';

/** The one part of the Express response used here. */
type Response = { set(headers: Record<string, string>): unknown };
const csvFile = (res: Response, name: string, body: string) => {
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`, 'Cache-Control': 'private, no-store' });
  return new StreamableFile(Buffer.from(body, 'utf8'));
};

/** Benchmarking and history of one vessel: to read, export (CSV) and email to the client's contacts. */
@Controller('vessels/:id')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('recipients') @RequirePermission('certificates.view', 'results.view', 'audits.viewAll')
  recipients(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.reports.recipients(a, id); }

  @Get('benchmark') @RequirePermission('results.view', 'audits.viewAll')
  benchmark(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.reports.benchmark(a, id); }

  @Get('benchmark/export') @RequirePermission('results.view', 'audits.viewAll')
  async benchmarkExport(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const b = await this.reports.benchmark(a, id);
    return csvFile(res, `benchmark-${b.vessel.ref}-${b.generated}.csv`, this.reports.benchmarkCsv(b));
  }

  @Post('benchmark/share') @HttpCode(200) @RequirePermission('results.view', 'audits.viewAll')
  shareBenchmark(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ShareDto) { return this.reports.share(a, id, 'benchmark', dto); }

  @Get('history') @RequirePermission('results.view', 'audits.viewAll')
  history(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.reports.history(a, id); }

  @Get('history/export') @RequirePermission('results.view', 'audits.viewAll')
  async historyExport(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const h = await this.reports.history(a, id);
    return csvFile(res, `history-${h.vessel.ref}-${h.generated}.csv`, this.reports.historyCsv(h));
  }

  @Get('certification') @RequirePermission('certificates.view', 'results.view', 'audits.viewAll')
  record(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.reports.record(a, id); }

  @Get('certification/export') @RequirePermission('certificates.view', 'results.view', 'audits.viewAll')
  async recordExport(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const r = await this.reports.record(a, id);
    return csvFile(res, `certification-${r.vessel.ref}-${r.generated}.csv`, this.reports.recordCsv(r));
  }

  @Post('certification/share') @HttpCode(200) @RequirePermission('certificates.view', 'results.view', 'audits.viewAll')
  shareRecord(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ShareDto) { return this.reports.share(a, id, 'record', dto); }

  @Post('history/share') @HttpCode(200) @RequirePermission('results.view', 'audits.viewAll')
  shareHistory(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ShareDto) { return this.reports.share(a, id, 'history', dto); }
}
