import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Res, StreamableFile } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { can } from '@gaf/access';
import { RequirePermission } from '../../auth/access.decorators';
import { CurrentActor, type Actor } from '../../auth/actor';
import { ExtendDto, IssueCertificateDto, LabelsDto, RevokeDto } from './certificates.dto';
import { CertificatesService } from './certificates.service';

/** The one part of the Express response used here. */
type Response = { set(headers: Record<string, string>): unknown };

@Controller()
export class CertificatesController {
  constructor(private readonly certs: CertificatesService) {}

  @Get(':scheme/certificates') @RequirePermission('certificates.view')
  list(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey) { return this.certs.list(scheme, can(a, 'invoices.view')); }

  /** The current version as the PDF the client receives, e.g. GA-S-2026-0001-v1.pdf. Only in the viewer's workspaces. */
  @Get('certificates/:id/pdf') @RequirePermission('certificates.view')
  async pdf(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.certs.pdf(a, id);
    res.set({
      'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${f.filename}"; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(f.content);
  }

  @Post(':scheme/certificates') @RequirePermission('certificates.issue')
  issue(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Body() dto: IssueCertificateDto) { return this.certs.issue(a, scheme, dto); }

  /** Inland: another level or Platinum label, which makes a new version. Seagoing: the GHG label (also Research, with certificates.ghg). */
  @Post('certificates/:id/labels') @RequirePermission('certificates.issue', 'certificates.ghg')
  labels(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LabelsDto) { return this.certs.labels(a, id, dto); }

  /** A later expiry date: a new version, and Finance is told so it can be invoiced. */
  @Post('certificates/:id/extend') @RequirePermission('certificates.issue')
  extend(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ExtendDto) { return this.certs.extend(a, id, dto); }

  @Post('certificates/:id/revoke') @RequirePermission('certificates.issue')
  revoke(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RevokeDto) { return this.certs.revoke(a, id, dto); }

  @Post('certificates/:id/review') @RequirePermission('certificates.issue')
  review(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.certs.review(a, id); }

  @Post('certificates/:id/send') @RequirePermission('certificates.issue')
  send(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.certs.send(a, id); }

  /** Business Support may also send the monthly list. */
  @Post(':scheme/amendments/:month/sent') @RequirePermission('certificates.issue', 'invoices.manage')
  amendmentsSent(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Param('month') month: string) { return this.certs.amendmentsSent(a, scheme, month); }
}
