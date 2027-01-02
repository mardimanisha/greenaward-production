import { ConflictException, Injectable } from '@nestjs/common';
import type { IncentiveKind, IncentiveProvider, SchemeKey } from '@gaf/checklist-schema';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { Actor } from '../../auth/actor';
import { assertInScheme } from '../../auth/scheme-access';
import { DatabaseService } from '../../database/database.service';
import type { IncentiveProvider as Row, Prisma } from '../../generated/prisma/client';
import type { IncentiveProviderDto, UpdateIncentiveProviderDto } from './incentives.dto';

const TEXTS = ['address', 'country', 'phone', 'website', 'contact', 'info', 'email', 'note'] as const;
const isDuplicate = (e: unknown) => (e as { code?: string })?.code === 'P2002';
/** The day in Amsterdam, where Green Award works. */
const today = () => new Date(`${new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' })}T00:00:00Z`);

const view = (r: Row): IncentiveProvider => ({
  id: r.id, scheme: r.scheme, name: r.name, kind: r.kind as IncentiveKind, incentive: r.incentive, shipTypes: r.shipTypes,
  ...Object.fromEntries(TEXTS.flatMap((k) => (r[k] === null ? [] : [[k, r[k]]]))),
  amendments: r.amendments, active: r.active, updatedOn: r.updatedOn.toISOString().slice(0, 10), updatedBy: r.updatedBy, version: r.version,
});
const fields = (d: IncentiveProviderDto, actor: Actor) => ({
  name: d.name, kind: d.kind, incentive: d.incentive, shipTypes: d.shipTypes, amendments: d.amendments, active: d.active,
  ...(Object.fromEntries(TEXTS.map((k) => [k, d[k] ?? null])) as Record<(typeof TEXTS)[number], string | null>),
  updatedOn: today(), updatedBy: actor.name,
});
const forLog = (p: IncentiveProvider) => JSON.parse(JSON.stringify(p)) as Prisma.InputJsonObject;

/** The providers of an incentive, per workspace. They are never deleted: one that stopped is set to not active. */
@Injectable()
export class IncentivesService {
  constructor(private readonly database: DatabaseService, private readonly log: AuditLogService) {}
  private get db() { return this.database.db; }

  async list(scheme: SchemeKey) {
    return (await this.db.incentiveProvider.findMany({ where: { scheme }, orderBy: { name: 'asc' } })).map(view);
  }

  async add(actor: Actor, scheme: SchemeKey, dto: IncentiveProviderDto) {
    return this.named(dto.name, () => this.db.$transaction(async (tx) => {
      const after = view(await tx.incentiveProvider.create({ data: { scheme, ...fields(dto, actor) } }));
      await this.log.record(actor, { action: 'incentive-provider.add', entity: 'incentive-provider', entityId: after.id, scheme, after: forLog(after) }, tx);
      return after;
    }));
  }

  async change(actor: Actor, id: string, dto: UpdateIncentiveProviderDto) {
    const row = assertInScheme(actor, await this.db.incentiveProvider.findUnique({ where: { id } }));
    return this.named(dto.name, () => this.db.$transaction(async (tx) => {
      const { count } = await tx.incentiveProvider.updateMany({ where: { id, version: dto.version }, data: { ...fields(dto, actor), version: { increment: 1 } } });
      if (!count) throw new ConflictException('A colleague has just changed this provider. Reload the page.');
      const after = view(await tx.incentiveProvider.findUniqueOrThrow({ where: { id } }));
      await this.log.record(actor, { action: 'incentive-provider.change', entity: 'incentive-provider', entityId: id, scheme: row.scheme, before: forLog(view(row)), after: forLog(after) }, tx);
      return after;
    }));
  }

  private async named<T>(name: string, save: () => Promise<T>): Promise<T> {
    try { return await save(); } catch (e) { if (isDuplicate(e)) throw new ConflictException(`${name} is already on the list.`); throw e; }
  }
}
