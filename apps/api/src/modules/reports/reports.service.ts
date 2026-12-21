import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { severityLabel, levelText, type SchemeKey } from '@gaf/checklist-schema';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { Actor } from '../../auth/actor';
import { assertInScheme } from '../../auth/scheme-access';
import { DatabaseService } from '../../database/database.service';
import { MailService } from '../../mail/mail.service';
import { nameFor, vesselRecipients } from '../../mail/recipients';
import { benchmarkEmail, certificationRecordEmail, historyEmail } from '../../mail/templates';
import { AuditsService } from '../audits/audits.service';
import type { ShareDto } from './reports.dto';

const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
const SCORED = ['Submitted', 'Approved'] as const;

/** One CSV cell: quoted when needed, and never read as a formula by Excel. */
const cell = (v: unknown) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const csv = (rows: unknown[][]) => `﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

export interface BenchmarkAudit { ref: string; type: string; date: string; status: string; result: string; pct: number }
export interface Benchmark {
  vessel: { id: string; name: string; ref: string; type: string; company: string; scheme: SchemeKey };
  audits: BenchmarkAudit[];
  latest: BenchmarkAudit | null;
  fleet: { average: number | null; vessels: number };
  sameType: { average: number | null; vessels: number };
  /** 1 is the best score in the scheme, by each vessel's latest scored audit. */
  rank: number | null;
  generated: string;
}

/**
 * Benchmarking and the history of a vessel, for the console and for emailing to the client. Scores come from the
 * shared scoring engine through AuditsService, never from the screen.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly database: DatabaseService, private readonly audits: AuditsService,
    private readonly mail: MailService, private readonly log: AuditLogService,
  ) {}

  private get db() { return this.database.db; }

  private async vessel(actor: Actor, id: string) {
    return assertInScheme(actor, await this.db.vessel.findUnique({
      where: { id }, include: { shipType: { select: { id: true, name: true } }, company: { select: { id: true, name: true } } },
    }));
  }

  /** Latest scored audit of every vessel in the scheme, with its score. */
  private async latestPerVessel(scheme: SchemeKey) {
    const rows = await this.db.audit.findMany({
      where: { scheme, status: { in: [...SCORED] } }, orderBy: { plannedDate: 'desc' },
      select: { id: true, vesselId: true, vessel: { select: { shipTypeId: true } } },
    });
    const latest = new Map<string, { auditId: string; shipTypeId: string }>();
    for (const r of rows) if (!latest.has(r.vesselId)) latest.set(r.vesselId, { auditId: r.id, shipTypeId: r.vessel.shipTypeId });
    const out: { vesselId: string; shipTypeId: string; pct: number }[] = [];
    for (const [vesselId, x] of latest) out.push({ vesselId, shipTypeId: x.shipTypeId, pct: (await this.audits.officialScore(x.auditId)).pct });
    return out;
  }

  async benchmark(actor: Actor, vesselId: string): Promise<Benchmark> {
    const v = await this.vessel(actor, vesselId);
    const own = await this.db.audit.findMany({
      where: { vesselId, status: { in: [...SCORED] } }, orderBy: { plannedDate: 'desc' }, include: { auditType: { select: { name: true } } },
    });
    const audits: BenchmarkAudit[] = [];
    for (const a of own) {
      const s = await this.audits.officialScore(a.id);
      audits.push({ ref: a.ref, type: a.auditType.name, date: ymd(a.plannedDate)!, status: a.status, result: s.result, pct: s.pct });
    }
    const fleet = await this.latestPerVessel(v.scheme);
    const same = fleet.filter((f) => f.shipTypeId === v.shipTypeId);
    const mine = fleet.find((f) => f.vesselId === vesselId);
    return {
      vessel: { id: v.id, name: v.name, ref: v.ref, type: v.shipType.name, company: v.company.name, scheme: v.scheme },
      audits, latest: audits[0] ?? null,
      fleet: { average: avg(fleet.map((f) => f.pct)), vessels: fleet.length },
      sameType: { average: avg(same.map((f) => f.pct)), vessels: same.length },
      rank: mine ? 1 + fleet.filter((f) => f.pct > mine.pct).length : null,
      generated: ymd(new Date())!,
    };
  }

  benchmarkCsv(b: Benchmark) {
    return csv([
      ['Green Award benchmark', b.vessel.name, b.vessel.ref, b.vessel.type, b.vessel.company],
      ['Generated', b.generated],
      ['Fleet average %', b.fleet.average, `${b.fleet.vessels} vessels`],
      [`${b.vessel.type} average %`, b.sameType.average, `${b.sameType.vessels} vessels`],
      ['Rank in the fleet', b.rank ? `${b.rank} of ${b.fleet.vessels}` : ''],
      [],
      ['Audit', 'Type', 'Date', 'Status', 'Result', 'Score %', 'Fleet average %', 'Difference'],
      ...b.audits.map((a) => [a.ref, a.type, a.date, a.status, a.result, a.pct, b.fleet.average, b.fleet.average === null ? '' : a.pct - b.fleet.average]),
    ]);
  }

  async history(actor: Actor, vesselId: string) {
    const v = await this.vessel(actor, vesselId);
    const [audits, certificates] = await Promise.all([
      this.db.audit.findMany({
        where: { vesselId }, orderBy: { plannedDate: 'desc' },
        include: { auditType: { select: { name: true } }, findings: { orderBy: { createdAt: 'asc' } } },
      }),
      this.db.certificate.findMany({ where: { vesselId }, orderBy: { issuedOn: 'desc' }, include: { events: { orderBy: { happenedOn: 'asc' } } } }),
    ]);
    const rows = [];
    for (const a of audits) {
      const s = (SCORED as readonly string[]).includes(a.status) ? await this.audits.officialScore(a.id) : null;
      rows.push({
        ref: a.ref, type: a.auditType.name, date: ymd(a.plannedDate)!, place: a.place, status: a.status, result: s?.result ?? null, pct: s?.pct ?? null,
        findings: a.findings.map((f) => ({ severity: f.severity, text: f.text, status: f.status, due: ymd(f.dueDate), closed: ymd(f.closedAt) })),
      });
    }
    return {
      vessel: { id: v.id, name: v.name, ref: v.ref, type: v.shipType.name, company: v.company.name, scheme: v.scheme, flag: v.flag, built: v.built },
      audits: rows,
      certificates: certificates.map((c) => ({
        number: c.number, scope: c.scope, level: levelText(c.level, c.platinum) || null, issued: ymd(c.issuedOn), expires: ymd(c.expiresOn), extendedTo: ymd(c.extendedTo),
        revoked: ymd(c.withdrawnAt), version: c.version,
        events: c.events.map((e) => ({ kind: e.kind, date: ymd(e.happenedOn), note: e.note })),
      })),
      generated: ymd(new Date())!,
    };
  }

  historyCsv(h: Awaited<ReturnType<ReportsService['history']>>) {
    return csv([
      ['Green Award history', h.vessel.name, h.vessel.ref, h.vessel.type, h.vessel.company],
      ['Generated', h.generated],
      [],
      ['Audits'],
      ['Audit', 'Type', 'Date', 'Place', 'Status', 'Result', 'Score %', 'Findings', 'Open findings'],
      ...h.audits.map((a) => [a.ref, a.type, a.date, a.place, a.status, a.result, a.pct, a.findings.length, a.findings.filter((f) => f.status !== 'Closed').length]),
      [],
      ['Findings'],
      ['Audit', 'Severity', 'Finding', 'Status', 'Due', 'Closed'],
      ...h.audits.flatMap((a) => a.findings.map((f) => [a.ref, severityLabel(f.severity), f.text, f.status, f.due, f.closed])),
      [],
      ['Certificates'],
      ['Number', 'Scope', 'Level', 'Issued', 'Expires', 'Extended to', 'Revoked', 'Version'],
      ...h.certificates.map((c) => [c.number, c.scope, c.level, c.issued, c.expires, c.extendedTo, c.revoked, c.version]),
    ]);
  }

  /**
   * The certification record of a vessel: whether it is certified now, at what level and until when, and every
   * certificate it has had with its extensions, date changes and withdrawal.
   */
  async record(actor: Actor, vesselId: string) {
    const v = await this.vessel(actor, vesselId);
    const certs = await this.db.certificate.findMany({
      where: { vesselId }, orderBy: { issuedOn: 'desc' },
      include: { events: { orderBy: [{ happenedOn: 'asc' }, { createdAt: 'asc' }] }, audit: { select: { ref: true } } },
    });
    const today = ymd(new Date())!;
    const soon = ymd(new Date(Date.now() + 90 * 86_400_000))!;
    const certificates = certs.map((c) => {
      const validUntil = ymd(c.extendedTo && c.extendedTo > c.expiresOn ? c.extendedTo : c.expiresOn)!;
      const issued = ymd(c.issuedOn)!;
      const status = c.withdrawnAt ? 'Withdrawn' : validUntil < today ? 'Expired' : issued > today ? 'Not yet valid' : validUntil <= soon ? 'Expiring' : 'Valid';
      return {
        id: c.id, number: c.number, scope: c.scope, level: levelText(c.level, c.platinum) || null, ghgLabel: c.ghgLabel, intermediate: c.intermediate,
        issued, expires: ymd(c.expiresOn)!, extendedTo: ymd(c.extendedTo), validUntil, nextSurvey: ymd(c.nextSurveyOn),
        withdrawn: ymd(c.withdrawnAt), withdrawnNote: c.withdrawnNote, version: c.version, audit: c.audit?.ref ?? null, status,
        events: c.events.map((e) => ({ kind: e.kind, date: ymd(e.happenedOn)!, from: ymd(e.fromOn), to: ymd(e.toOn), note: e.note })),
      };
    });
    const current = certificates.find((c) => c.status === 'Valid' || c.status === 'Expiring');
    const last = certificates[0];
    const status = current
      ? { label: current.status === 'Expiring' ? 'Certified, renewal due' : 'Certified', tone: current.status === 'Expiring' ? 'warn' : 'ok',
        detail: `${current.level ?? 'Green Award'} certificate ${current.number}, valid until ${current.validUntil}${current.nextSurvey && current.nextSurvey >= today ? `; next survey due by ${current.nextSurvey}` : ''}.` }
      : last
        ? { label: last.status === 'Withdrawn' ? 'Certificate withdrawn' : 'Not certified', tone: 'bad', detail: `Last certificate ${last.number}: ${last.status === 'Withdrawn' ? `withdrawn on ${last.withdrawn}` : `valid until ${last.validUntil}`}.` }
        : { label: 'Not certified', tone: 'muted', detail: 'No Green Award certificate has been issued for this vessel.' };
    return {
      vessel: { id: v.id, name: v.name, ref: v.ref, type: v.shipType.name, company: v.company.name, scheme: v.scheme, flag: v.flag, built: v.built },
      status, current: current?.id ?? null, certificates, generated: today,
    };
  }

  recordCsv(r: Awaited<ReturnType<ReportsService['record']>>) {
    return csv([
      ['Green Award certification record', r.vessel.name, r.vessel.ref, r.vessel.type, r.vessel.company],
      ['Generated', r.generated],
      ['Status', r.status.label, r.status.detail],
      [],
      ['Certificate', 'Scope', 'Level', 'GHG label', 'Issued', 'Expires', 'Extended to', 'Valid until', 'Next survey', 'Status', 'Version', 'Issued on audit', 'Withdrawn', 'Reason'],
      ...r.certificates.map((c) => [c.number, c.scope, c.level, c.ghgLabel, c.issued, c.expires, c.extendedTo, c.validUntil, c.nextSurvey, c.status, c.version, c.audit, c.withdrawn, c.withdrawnNote]),
      [],
      ['Changes'],
      ['Certificate', 'Change', 'Date', 'From', 'To', 'Note'],
      ...r.certificates.flatMap((c) => c.events.map((e) => [c.number, e.kind, e.date, e.from, e.to, e.note])),
    ]);
  }

  /** The client contacts this vessel's reports may be sent to. */
  async recipients(actor: Actor, vesselId: string) {
    await this.vessel(actor, vesselId);
    return vesselRecipients(this.db, vesselId);
  }

  async share(actor: Actor, vesselId: string, what: 'benchmark' | 'history' | 'record', dto: ShareDto) {
    const contacts = await this.recipients(actor, vesselId);
    const allowed = new Set(contacts.map((r) => r.email));
    const to = [...new Set(dto.to.map((x) => x.trim().toLowerCase()))];
    const unknown = to.filter((x) => !allowed.has(x));
    if (unknown.length) throw new BadRequestException(`Not a contact of this vessel or its company: ${unknown.join(', ')}. Add them in the register first.`);
    const sender = await this.db.staff.findUnique({ where: { userId: actor.userId }, select: { name: true, email: true } });
    const name = nameFor(contacts, to);
    const note = dto.message?.trim() || undefined;

    let message;
    if (what === 'benchmark') {
      const b = await this.benchmark(actor, vesselId);
      if (!b.latest) throw new NotFoundException('This vessel has no scored audit yet, so there is nothing to benchmark.');
      message = benchmarkEmail({ to, name, b, note, from: sender?.name ?? actor.name, attachment: { filename: `benchmark-${b.vessel.ref}-${b.generated}.csv`, content: this.benchmarkCsv(b), contentType: 'text/csv' } });
    } else if (what === 'record') {
      const r = await this.record(actor, vesselId);
      message = certificationRecordEmail({ to, name, r, note, from: sender?.name ?? actor.name, attachment: { filename: `certification-${r.vessel.ref}-${r.generated}.csv`, content: this.recordCsv(r), contentType: 'text/csv' } });
    } else {
      const h = await this.history(actor, vesselId);
      message = historyEmail({ to, name, h, note, from: sender?.name ?? actor.name, attachment: { filename: `history-${h.vessel.ref}-${h.generated}.csv`, content: this.historyCsv(h), contentType: 'text/csv' } });
    }
    const sent = await this.mail.send({ ...message, ...(sender?.email ? { replyTo: sender.email } : {}) });
    if (!sent.length) throw new BadRequestException('The email could not be sent. Try again later.');
    const v = await this.vessel(actor, vesselId);
    await this.log.record(actor, { action: `report.share-${what}`, entity: 'vessel', entityId: vesselId, scheme: v.scheme, after: { to: sent, ...(note ? { note } : {}) } });
    return { sentTo: sent };
  }
}
