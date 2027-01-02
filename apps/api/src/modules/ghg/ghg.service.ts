import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { applyGhg, GHG_FIRST_YEAR, GHG_FUELS, GHG_LEVEL2_FROM, GhgError, type GhgAction, type GhgConsent, type GhgFuels, type GhgMethane, type GhgRecord } from '@gaf/checklist-schema';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { Actor } from '../../auth/actor';
import { assertInScheme } from '../../auth/scheme-access';
import { DatabaseService } from '../../database/database.service';
import type { GhgRecord as Row, Prisma } from '../../generated/prisma/client';
import type { GhgActionDto } from './ghg.dto';

const DATES = ['requestedOn', 'receivedOn', 'refusedOn', 'excludedOn', 'assessedOn', 'informedOn', 'consentAskedOn', 'consentOn', 'publishedOn'] as const;
const TEXTS = ['engine', 'method', 'verifier', 'otherSource', 'assessedBy', 'label', 'suggested', 'reason', 'note'] as const;
const NUMBERS = ['cii', 'otherShare', 'level2From'] as const;
const ymd = (d: Date | null) => d?.toISOString().slice(0, 10);
const day = (s: string | undefined) => (s ? new Date(`${s}T00:00:00Z`) : null);
/** The day in Amsterdam, where Green Award works. */
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' });
const isDuplicate = (e: unknown) => (e as { code?: string })?.code === 'P2002';

/** A database row as the shared rules use it: numbers and dates as text, empty fields left out. */
function toRecord(r: Row): GhgRecord {
  const fuels: GhgFuels = {};
  for (const f of GHG_FUELS) if (r[f.key] !== null) fuels[f.key] = Number(r[f.key]);
  const out: Record<string, unknown> = {
    vesselId: r.vesselId, year: r.year, newShip: r.newShip || undefined, from: ymd(r.periodFrom), to: ymd(r.periodTo),
    methane: (r.methane as GhgMethane | null) ?? undefined, consent: (r.consent as GhgConsent | null) ?? undefined,
    fuels: Object.keys(fuels).length ? fuels : undefined, updatedOn: ymd(r.updatedOn), updatedBy: r.updatedBy, version: r.version,
  };
  for (const k of DATES) out[k] = ymd(r[k]);
  for (const k of TEXTS) out[k] = r[k] ?? undefined;
  for (const k of NUMBERS) out[k] = r[k] === null ? undefined : Number(r[k]);
  return out as unknown as GhgRecord;
}
function toRow(r: GhgRecord) {
  return {
    newShip: !!r.newShip, periodFrom: day(r.from), periodTo: day(r.to), methane: r.methane ?? null, consent: r.consent ?? null,
    updatedOn: day(r.updatedOn)!, updatedBy: r.updatedBy, version: r.version,
    ...Object.fromEntries(GHG_FUELS.map((f) => [f.key, r.fuels?.[f.key] ?? null])),
    ...Object.fromEntries(DATES.map((k) => [k, day(r[k])])),
    ...Object.fromEntries([...TEXTS, ...NUMBERS].map((k) => [k, r[k] ?? null])),
  } satisfies Omit<Prisma.GhgRecordUncheckedCreateInput, 'scheme' | 'vesselId' | 'year'>;
}

/** The yearly GHG records. The rules are in @gaf/checklist-schema (ghg.ts); this stores them and keeps the certificate's label in step. */
@Injectable()
export class GhgService {
  constructor(private readonly database: DatabaseService, private readonly log: AuditLogService) {}
  private get db() { return this.database.db; }

  private async level2From() {
    const s = await this.db.ghgSetting.findUnique({ where: { scheme: 'sea' } });
    return s ? Number(s.level2From) : GHG_LEVEL2_FROM;
  }

  async list() {
    const [rows, level2From] = await Promise.all([this.db.ghgRecord.findMany({ where: { scheme: 'sea' }, orderBy: [{ year: 'desc' }, { vesselId: 'asc' }] }), this.level2From()]);
    return { level2From, records: rows.map(toRecord) };
  }

  async settings(actor: Actor, level2From: number) {
    const before = await this.level2From();
    await this.db.$transaction(async (tx) => {
      await tx.ghgSetting.upsert({ where: { scheme: 'sea' }, create: { scheme: 'sea', level2From, updatedBy: actor.userId }, update: { level2From, updatedBy: actor.userId } });
      await this.log.record(actor, { action: 'ghg.settings', entity: 'ghgSetting', entityId: 'sea', scheme: 'sea', before: { level2From: before }, after: { level2From } }, tx);
    });
    return { level2From };
  }

  async act(actor: Actor, vesselId: string, year: number, dto: GhgActionDto) {
    const vessel = assertInScheme(actor, await this.db.vessel.findUnique({ where: { id: vesselId }, select: { id: true, scheme: true } }));
    if (vessel.scheme !== 'sea') throw new BadRequestException('Only Seagoing ships have a GHG label.');
    const now = today();
    if (year < GHG_FIRST_YEAR || year > Number(now.slice(0, 4))) throw new BadRequestException(`The year must be from ${GHG_FIRST_YEAR} up to this year.`);

    const [row, last, level2From] = await Promise.all([
      this.db.ghgRecord.findUnique({ where: { vesselId_year: { vesselId, year } } }),
      this.db.ghgRecord.findFirst({ where: { vesselId, year: { lt: year } }, orderBy: { year: 'desc' } }),
      this.level2From(),
    ]);
    const changed = () => new ConflictException('Someone else just changed this GHG record. Reload and try again.');
    if ((row?.version ?? 0) !== dto.version) throw changed();
    const { version, ...action } = dto;
    let next: GhgRecord;
    try {
      next = applyGhg(row ? toRecord(row) : undefined, action as GhgAction, { vesselId, year, today: now, by: actor.name, level2From, previous: last ? toRecord(last) : undefined });
    } catch (e) {
      if (e instanceof GhgError) throw new BadRequestException(e.message);
      throw e;
    }

    try {
      return await this.db.$transaction(async (tx) => {
        const data = toRow(next);
        if (row) {
          const { count } = await tx.ghgRecord.updateMany({ where: { id: row.id, version }, data });
          if (!count) throw changed();
        } else await tx.ghgRecord.create({ data: { scheme: 'sea', vesselId, year, ...data } });
        const certificate = dto.kind === 'assess' ? await this.toCertificate(tx, vesselId, year, next.label ?? null) : null;
        await this.log.record(actor, {
          action: `ghg.${dto.kind}`, entity: 'vessel', entityId: vesselId, scheme: 'sea',
          before: { year, version, label: row?.label ?? null }, after: { year, version: next.version, label: next.label ?? null, ...(next.reason ? { reason: next.reason } : {}), ...(certificate ? { certificate: certificate.id } : {}) },
        }, tx);
        return { record: next, certificate };
      });
    } catch (e) {
      if (isDuplicate(e)) throw changed();
      throw e;
    }
  }

  /** The label of the latest year also goes on the ship's current certificate record, where the lists, reports and portal read it. */
  private async toCertificate(tx: Prisma.TransactionClient, vesselId: string, year: number, ghgLabel: string | null) {
    if (await tx.ghgRecord.findFirst({ where: { vesselId, year: { gt: year }, assessedOn: { not: null } }, select: { id: true } })) return null;
    const cert = await tx.certificate.findFirst({ where: { vesselId, scheme: 'sea', scope: 'ship', withdrawnAt: null }, orderBy: { issuedOn: 'desc' }, select: { id: true } });
    if (!cert) return null;
    await tx.certificate.update({ where: { id: cert.id }, data: { ghgLabel } });
    return { id: cert.id, ghgLabel };
  }
}
