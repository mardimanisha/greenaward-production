import { Controller, ForbiddenException, Get, Inject, NotFoundException, Param, ParseIntPipe, Req, Res, StreamableFile } from '@nestjs/common';
import { Public } from '../auth/access.decorators';
import { InboxTransport, type SavedMail } from './inbox.transport';
import { MAIL_TRANSPORT, type MailTransport } from './mail.types';

/** The parts of Express's request and response used here. */
type Request = { ip?: string; socket?: { remoteAddress?: string } };
type Response = { set(headers: Record<string, string>): unknown };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
/** Pages here never run scripts; the email itself is shown in a sandboxed frame. */
const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-src 'self'",
};

const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:Arial,sans-serif;margin:24px;color:#10263A;background:#F6F9FB}a{color:#0071AE}table{border-collapse:collapse;width:100%;background:#fff}
td,th{padding:8px 10px;border-bottom:1px solid #DCE4EA;text-align:left;font-size:14px;vertical-align:top}th{background:#EEF4F8}.muted{color:#55697A;font-size:13px}
.note{background:#FFF7E0;border:1px solid #F0D58C;padding:8px 12px;border-radius:6px;margin:12px 0}iframe{width:100%;height:70vh;border:1px solid #DCE4EA;background:#fff}
pre{white-space:pre-wrap;background:#fff;border:1px solid #DCE4EA;padding:12px}</style></head><body>${body}</body></html>`;

/**
 * The local test inbox: lists and shows the emails saved by MAIL_TRANSPORT=inbox, at http://localhost:4000/v1/dev/mail.
 * Answers only when that transport is on, and only to this machine.
 */
@Controller('dev/mail')
export class DevInboxController {
  constructor(@Inject(MAIL_TRANSPORT) private readonly transport: MailTransport) {}

  private inbox(req: Request): InboxTransport {
    if (!(this.transport instanceof InboxTransport)) throw new NotFoundException('The test inbox is off. Set MAIL_TRANSPORT=inbox in apps/api/.env and restart the API.');
    const ip = req.ip ?? req.socket?.remoteAddress ?? '';
    if (!LOOPBACK.has(ip)) throw new ForbiddenException('The test inbox can only be opened on the machine running the API.');
    return this.transport;
  }

  @Get() @Public()
  async list(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const mails = await this.inbox(req).list();
    res.set(PAGE_HEADERS);
    const rows = mails.map((m) => `<tr><td class="muted">${esc(new Date(m.at).toLocaleString('en-GB'))}</td><td>${esc(m.to.join(', '))}</td>
      <td><a href="mail/${esc(m.id)}">${esc(m.subject)}</a>${m.attachments.length ? ' 📎' : ''}</td><td class="muted">${esc(m.kind)}</td></tr>`).join('');
    return page('Test inbox', `<h1>Test inbox</h1>
      <p class="note">Local testing: these emails were <b>not sent</b>. They are saved in apps/api/.data/mail. Reload the page to see new ones.</p>
      <table><tr><th>When</th><th>To</th><th>Subject</th><th>Kind</th></tr>${rows || '<tr><td colspan="4" class="muted">No emails yet. Plan or approve an audit, send a certificate or share a report.</td></tr>'}</table>`);
  }

  @Get(':id') @Public()
  async show(@Req() req: Request, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const m = await this.find(req, id);
    res.set(PAGE_HEADERS);
    const files = m.attachments.map((a, i) => `<a href="${esc(m.id)}/attachments/${i}">${esc(a.filename)}</a>`).join(', ');
    return page(m.subject, `<p><a href="../mail">← Test inbox</a></p><h1>${esc(m.subject)}</h1>
      <table><tr><th>From</th><td>${esc(m.from)}</td></tr><tr><th>To</th><td>${esc(m.to.join(', '))}</td></tr>
      ${m.replyTo ? `<tr><th>Reply to</th><td>${esc(m.replyTo)}</td></tr>` : ''}<tr><th>When</th><td>${esc(new Date(m.at).toLocaleString('en-GB'))}</td></tr>
      ${files ? `<tr><th>Attachments</th><td>${files}</td></tr>` : ''}</table>
      <h2>As the recipient sees it</h2>${m.html ? `<iframe sandbox title="Email" srcdoc="${esc(m.html)}"></iframe>` : ''}
      <h2>Plain text</h2><pre>${esc(m.text)}</pre>`);
  }

  @Get(':id/attachments/:n') @Public()
  async attachment(@Req() req: Request, @Param('id') id: string, @Param('n', ParseIntPipe) n: number, @Res({ passthrough: true }) res: Response) {
    const a = (await this.find(req, id)).attachments[n];
    if (!a) throw new NotFoundException();
    const ascii = a.filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    res.set({ 'Content-Type': a.contentType, 'Content-Disposition': `attachment; filename="${ascii}"`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    return new StreamableFile(Buffer.from(a.base64, 'base64'));
  }

  private async find(req: Request, id: string): Promise<SavedMail> {
    const m = await this.inbox(req).get(id);
    if (!m) throw new NotFoundException('No such email in the test inbox.');
    return m;
  }
}
