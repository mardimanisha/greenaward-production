import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { Actor } from '../../auth/actor';
import { assertInScheme } from '../../auth/scheme-access';
import { DatabaseService } from '../../database/database.service';
import type { Prisma } from '../../generated/prisma/client';
import { refProblem } from '../portal/vessel-ref';
import type { ContactVesselsDto, CreateCompanyDto, CreateVesselContactDto, CreateVesselDto, UpdateCompanyDto, UpdateVesselContactDto, UpdateVesselDto } from './register.dto';

const CONTACT_SELECT = { id: true, name: true, role: true, email: true, phone: true, main: true } as const;
/** A company contact, with the vessels it covers when not all of them. */
const COMPANY_CONTACT_SELECT = { ...CONTACT_SELECT, access: true, allVessels: true, vessels: { select: { vesselId: true } } } as const;
const CONTACT_ORDER = [{ main: 'desc' }, { name: 'asc' }] as const;

export const VESSEL_SELECT = {
  id: true, scheme: true, name: true, ref: true, flag: true, built: true, homePort: true, details: true, companyId: true, owner: true, active: true,
  shipType: { select: { code: true, name: true } }, company: { select: { id: true, name: true } },
  /** Who to reach about this ship. Empty: use the company's main contact. */
  contacts: { select: CONTACT_SELECT, orderBy: [...CONTACT_ORDER] },
} satisfies Prisma.VesselSelect;

const COMPANY_SELECT = {
  id: true, scheme: true, name: true, country: true, address: true, postalAddress: true, invoiceAddress: true, invoiceEmail: true,
  vat: true, registration: true, imoNumber: true, website: true, phone: true, email: true, state: true,
  /** The company's own contacts, read-only here; the client manages them in the portal. */
  contacts: { select: COMPANY_CONTACT_SELECT, orderBy: [...CONTACT_ORDER] }, _count: { select: { vessels: true } },
} satisfies Prisma.CompanySelect;

type CompanyRow = Prisma.CompanyGetPayload<{ select: typeof COMPANY_SELECT }>;
type ContactRow = CompanyRow['contacts'][number];
const contactView = ({ vessels, ...c }: ContactRow) => ({ ...c, email: c.email ?? '', vesselIds: c.allVessels ? [] : vessels.map((v) => v.vesselId) });
const companyView = ({ _count, contacts, ...c }: CompanyRow) => ({ ...c, contacts: contacts.map(contactView), vessels: _count.vessels });
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** Companies and ships in the register: read for everyone with register.view, changes for register.manage. */
@Injectable()
export class RegisterService {
  constructor(private readonly database: DatabaseService, private readonly log: AuditLogService) {}
  private get db() { return this.database.db; }

  async companies(scheme: SchemeKey) {
    return (await this.db.company.findMany({ where: { scheme }, select: COMPANY_SELECT, orderBy: { name: 'asc' } })).map(companyView);
  }

  /** The workspace's ship types, as the console's lists and the builder use them. */
  async shipTypes(scheme: SchemeKey) {
    return this.db.shipType.findMany({ where: { scheme }, select: { code: true, name: true, note: true }, orderBy: { name: 'asc' } });
  }

  /** Ships verified against the ship waste criteria (sea only), with the criteria themselves. */
  async shipWaste() {
    const ymd = (d: Date) => d.toISOString().slice(0, 10);
    const [criteria, ships] = await Promise.all([
      this.db.shipWasteCriterion.findMany({ orderBy: { number: 'asc' } }),
      this.db.shipWasteVerification.findMany({ orderBy: [{ name: 'asc' }, { imo: 'asc' }], include: { company: { select: { name: true } } } }),
    ]);
    return {
      criteria: criteria.map((c) => ({ n: c.number, code: c.code, text: c.text, annex: c.annex, mandatory: c.mandatory })),
      ships: ships.map((s) => ({
        id: s.id, imo: s.imo, name: s.name, type: s.shipType, company: s.company?.name ?? s.companyName, companyId: s.companyId, vesselId: s.vesselId,
        issued: ymd(s.issuedOn), validUntil: ymd(s.validUntil), met: s.met,
      })),
    };
  }

  async createCompany(actor: Actor, scheme: SchemeKey, dto: CreateCompanyDto) {
    const name = dto.name.trim();
    if (await this.db.company.findFirst({ where: { scheme, name }, orderBy: { state: 'asc' } })) throw new ConflictException('A company with this name is already registered in this scheme.');
    return this.db.$transaction(async (tx) => {
      const c = await tx.company.create({ data: { ...clean({ ...dto, invoiceEmail: dto.invoiceEmail?.toLowerCase(), email: dto.email?.toLowerCase() }), name, scheme }, select: COMPANY_SELECT });
      await this.log.record(actor, { action: 'company.create', entity: 'company', entityId: c.id, scheme, after: { name } }, tx);
      return companyView(c);
    });
  }

  async updateCompany(actor: Actor, id: string, dto: UpdateCompanyDto) {
    const before = assertInScheme(actor, await this.db.company.findUnique({ where: { id }, select: COMPANY_SELECT }));
    const name = dto.name?.trim();
    if (name && name !== before.name && (await this.db.company.findFirst({ where: { scheme: before.scheme, name }, orderBy: { state: 'asc' } }))) throw new ConflictException('A company with this name is already registered in this scheme.');
    return this.db.$transaction(async (tx) => {
      const c = await tx.company.update({ where: { id }, data: clean({ ...dto, name, invoiceEmail: dto.invoiceEmail?.toLowerCase(), email: dto.email?.toLowerCase() }), select: COMPANY_SELECT });
      await this.log.record(actor, { action: 'company.update', entity: 'company', entityId: id, scheme: before.scheme, before: companyView(before) as Prisma.InputJsonValue, after: companyView(c) as Prisma.InputJsonValue }, tx);
      return companyView(c);
    });
  }

  private async shipType(scheme: SchemeKey, code: string) {
    const t = await this.db.shipType.findUnique({ where: { scheme_code: { scheme, code } } });
    if (!t) throw new BadRequestException(`Unknown ship type "${code}".`);
    return t;
  }

  async createVessel(actor: Actor, scheme: SchemeKey, dto: CreateVesselDto) {
    const type = await this.shipType(scheme, dto.type);
    const ref = dto.ref.trim();
    const problem = refProblem(scheme, scheme === 'inland' && dto.type === 'terminal' ? 'terminal' : 'cargo', ref);
    if (problem) throw new BadRequestException(problem);
    if (!(await this.db.company.findFirst({ where: { id: dto.companyId, scheme } }))) throw new BadRequestException('That company is not in this scheme.');
    if (await this.db.vessel.findUnique({ where: { scheme_ref: { scheme, ref } } })) throw new ConflictException('A ship or vessel with this number is already registered.');
    return this.db.$transaction(async (tx) => {
      const v = await tx.vessel.create({ data: { scheme, name: dto.name.trim(), ref, shipTypeId: type.id, companyId: dto.companyId, flag: dto.flag, built: dto.built, homePort: dto.homePort }, select: VESSEL_SELECT });
      await this.log.record(actor, { action: 'vessel.create', entity: 'vessel', entityId: v.id, scheme, after: { name: v.name, ref, type: dto.type, companyId: dto.companyId } }, tx);
      return v;
    });
  }

  async updateVessel(actor: Actor, id: string, dto: UpdateVesselDto) {
    const before = assertInScheme(actor, await this.db.vessel.findUnique({ where: { id }, select: VESSEL_SELECT }));
    const type = dto.type ? await this.shipType(before.scheme, dto.type) : undefined;
    if (dto.companyId && !(await this.db.company.findFirst({ where: { id: dto.companyId, scheme: before.scheme } }))) throw new BadRequestException('That company is not in this scheme.');
    return this.db.$transaction(async (tx) => {
      const v = await tx.vessel.update({ where: { id }, data: clean({ name: dto.name?.trim(), shipTypeId: type?.id, companyId: dto.companyId, flag: dto.flag, built: dto.built, homePort: dto.homePort }), select: VESSEL_SELECT });
      await this.log.record(actor, { action: 'vessel.update', entity: 'vessel', entityId: id, scheme: before.scheme, before: { name: before.name, type: before.shipType.code, companyId: before.companyId, flag: before.flag }, after: { name: v.name, type: v.shipType.code, companyId: v.companyId, flag: v.flag } }, tx);
      return v;
    });
  }

  /**
   * Company-to-vessel access: a company contact covers all the company's vessels, or only the listed ones. It then sees
   * only those in the portal, and only hears about them by email.
   */
  async setContactVessels(actor: Actor, contactId: string, dto: ContactVesselsDto) {
    const before = assertInScheme(actor, await this.db.clientContact.findUnique({ where: { id: contactId }, select: { id: true, scheme: true, name: true, companyId: true, main: true, allVessels: true, vessels: { select: { vesselId: true } } } }));
    const ids = [...new Set(dto.vesselIds ?? [])];
    if (!dto.allVessels) {
      if (before.main) throw new BadRequestException('The main contact covers all of the company\'s vessels. Make another contact the main contact first.');
      if (!ids.length) throw new BadRequestException('Choose at least one vessel, or all vessels.');
      const own = await this.db.vessel.count({ where: { id: { in: ids }, companyId: before.companyId } });
      if (own !== ids.length) throw new BadRequestException('Every vessel must belong to this contact\'s company.');
    }
    return this.db.$transaction(async (tx) => {
      await tx.clientContactVessel.deleteMany({ where: { contactId } });
      if (!dto.allVessels) await tx.clientContactVessel.createMany({ data: ids.map((vesselId) => ({ contactId, vesselId })) });
      const c = await tx.clientContact.update({ where: { id: contactId }, data: { allVessels: dto.allVessels }, select: COMPANY_CONTACT_SELECT });
      await this.log.record(actor, {
        action: 'company.contact.vessels', entity: 'client_contact', entityId: contactId, scheme: before.scheme,
        before: { allVessels: before.allVessels, vesselIds: before.vessels.map((v) => v.vesselId) }, after: { allVessels: dto.allVessels, vesselIds: dto.allVessels ? [] : ids },
      }, tx);
      return contactView(c);
    });
  }

  private async vesselFor(actor: Actor, id: string) {
    return assertInScheme(actor, await this.db.vessel.findUnique({ where: { id }, select: { id: true, scheme: true, name: true } }));
  }

  async addVesselContact(actor: Actor, vesselId: string, dto: CreateVesselContactDto) {
    const vessel = await this.vesselFor(actor, vesselId);
    const email = dto.email.trim().toLowerCase();
    if (await this.db.vesselContact.findUnique({ where: { vesselId_email: { vesselId, email } } })) throw new ConflictException('This email address is already a contact here.');
    return this.db.$transaction(async (tx) => {
      // The first contact of a ship is its main contact; naming another one moves the mark.
      const first = (await tx.vesselContact.count({ where: { vesselId } })) === 0;
      const main = dto.main ?? first;
      if (main) await tx.vesselContact.updateMany({ where: { vesselId, main: true }, data: { main: false } });
      const c = await tx.vesselContact.create({ data: { scheme: vessel.scheme, vesselId, name: dto.name.trim(), role: dto.role?.trim() || null, email, phone: dto.phone?.trim() || null, main }, select: CONTACT_SELECT });
      await this.log.record(actor, { action: 'vessel.contact.add', entity: 'vessel', entityId: vesselId, scheme: vessel.scheme, after: { name: c.name, email } }, tx);
      return c;
    });
  }

  async updateVesselContact(actor: Actor, id: string, dto: UpdateVesselContactDto) {
    const before = assertInScheme(actor, await this.db.vesselContact.findUnique({ where: { id } }));
    const email = dto.email?.trim().toLowerCase();
    if (email && email !== before.email && (await this.db.vesselContact.findUnique({ where: { vesselId_email: { vesselId: before.vesselId, email } } }))) throw new ConflictException('This email address is already a contact here.');
    return this.db.$transaction(async (tx) => {
      if (dto.main) await tx.vesselContact.updateMany({ where: { vesselId: before.vesselId, main: true, NOT: { id } }, data: { main: false } });
      const c = await tx.vesselContact.update({ where: { id }, data: clean({ name: dto.name?.trim(), role: dto.role?.trim(), email, phone: dto.phone?.trim(), main: dto.main }), select: CONTACT_SELECT });
      await this.log.record(actor, { action: 'vessel.contact.update', entity: 'vessel', entityId: before.vesselId, scheme: before.scheme, before: { name: before.name, email: before.email }, after: { name: c.name, email: c.email } }, tx);
      return c;
    });
  }

  async removeVesselContact(actor: Actor, id: string) {
    const before = assertInScheme(actor, await this.db.vesselContact.findUnique({ where: { id } }));
    await this.db.$transaction(async (tx) => {
      await tx.vesselContact.delete({ where: { id } });
      // Keep a main contact while any remain.
      if (before.main) {
        const next = await tx.vesselContact.findFirst({ where: { vesselId: before.vesselId }, orderBy: { name: 'asc' } });
        if (next) await tx.vesselContact.update({ where: { id: next.id }, data: { main: true } });
      }
      await this.log.record(actor, { action: 'vessel.contact.remove', entity: 'vessel', entityId: before.vesselId, scheme: before.scheme, before: { name: before.name, email: before.email } }, tx);
    });
    return { ok: true };
  }
}
