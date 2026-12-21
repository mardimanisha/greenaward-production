import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { Actor } from '../../auth/actor';
import { assertInScheme } from '../../auth/scheme-access';
import { DatabaseService } from '../../database/database.service';
import type { Prisma } from '../../generated/prisma/client';
import { refProblem } from '../portal/vessel-ref';
import type { ContactVesselsDto, CreateCompanyContactDto, CreateCompanyDto, CreateVesselContactDto, CreateVesselDto, UpdateCompanyContactDto, UpdateCompanyDto, UpdateVesselContactDto, UpdateVesselDto } from './register.dto';

const CONTACT_SELECT = { id: true, name: true, role: true, email: true, phone: true, main: true } as const;
/** A company contact, with the vessels it covers when not all of them. */
const COMPANY_CONTACT_SELECT = { ...CONTACT_SELECT, access: true, allVessels: true, vessels: { select: { vesselId: true } } } as const;
const CONTACT_ORDER = [{ main: 'desc' }, { name: 'asc' }] as const;

export const VESSEL_SELECT = {
  id: true, scheme: true, name: true, ref: true, flag: true, built: true, homePort: true, details: true, companyId: true, owner: true, active: true, invoiceEmails: true,
  shipType: { select: { code: true, name: true } }, company: { select: { id: true, name: true } },
  /** Who to reach about this ship. Empty: use the company's main contact. */
  contacts: { select: CONTACT_SELECT, orderBy: [...CONTACT_ORDER] },
} satisfies Prisma.VesselSelect;

const COMPANY_SELECT = {
  id: true, scheme: true, name: true, country: true, address: true, postalAddress: true, invoiceAddress: true, invoiceEmail: true,
  vat: true, registration: true, imoNumber: true, website: true, phone: true, email: true, state: true,
  moreEmails: true, moreInvoiceEmails: true, shipTypes: true,
  /** The company's own contacts. */
  contacts: { select: COMPANY_CONTACT_SELECT, orderBy: [...CONTACT_ORDER] }, _count: { select: { vessels: true } },
} satisfies Prisma.CompanySelect;

type CompanyRow = Prisma.CompanyGetPayload<{ select: typeof COMPANY_SELECT }>;
type ContactRow = CompanyRow['contacts'][number];
const contactView = ({ vessels, ...c }: ContactRow) => ({ ...c, email: c.email ?? '', vesselIds: c.allVessels ? [] : vessels.map((v) => v.vesselId) });
const companyView = ({ _count, contacts, ...c }: CompanyRow) => ({ ...c, contacts: contacts.map(contactView), vessels: _count.vessels });
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** Email addresses in lower case, each once. Undefined (not sent) and null (emptied) stay as they are. */
const low = (e?: string | null) => (e == null ? e : e.trim().toLowerCase());
const lows = (l?: string[] | null) => (l ? [...new Set(l.map((e) => e.trim().toLowerCase()))] : undefined);
/** The fields of a company as they are stored. An empty text removes what was there. */
const companyData = ({ moreEmails, moreInvoiceEmails, shipTypes, state, email, invoiceEmail, ...text }: Omit<UpdateCompanyDto, 'name'>) => clean({
  ...(Object.fromEntries(Object.entries(text).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v])) as typeof text),
  email: low(email), invoiceEmail: low(invoiceEmail), moreEmails: lows(moreEmails), moreInvoiceEmails: lows(moreInvoiceEmails),
  shipTypes: shipTypes ? [...new Set(shipTypes)].sort() : undefined, state: state ?? undefined,
});
const isDuplicate = (e: unknown) => (e as { code?: string })?.code === 'P2002';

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

  /**
   * A name can be registered a second time only for other ship types, as with a manager that runs its tankers and its
   * bulk carriers as separate companies. Without ship types it would be impossible to tell the two apart.
   */
  private async assertName(scheme: SchemeKey, name: string, shipTypes: string[], exceptId?: string) {
    const same = await this.db.company.findMany({ where: { scheme, name, ...(exceptId ? { NOT: { id: exceptId } } : {}) }, select: { shipTypes: true, vessels: { where: { active: true }, select: { shipType: { select: { code: true } } } } } });
    if (!same.length) return;
    const taken = new Set(same.flatMap((c) => [...c.shipTypes, ...c.vessels.map((v) => v.shipType.code)]));
    if (!shipTypes.length) throw new ConflictException('A company with this name is already registered in this scheme. If this is another company, choose its ship types to tell them apart.');
    if (shipTypes.some((t) => taken.has(t))) throw new ConflictException('A company with this name is already registered in this scheme for one of these ship types.');
  }

  private async assertShipTypes(scheme: SchemeKey, codes?: string[]) {
    if (!codes?.length) return;
    const known = new Set((await this.db.shipType.findMany({ where: { scheme }, select: { code: true } })).map((t) => t.code));
    const bad = codes.find((c) => !known.has(c));
    if (bad) throw new BadRequestException(`Unknown ship type "${bad}".`);
  }

  async createCompany(actor: Actor, scheme: SchemeKey, dto: CreateCompanyDto) {
    const name = dto.name.trim();
    await this.assertShipTypes(scheme, dto.shipTypes);
    await this.assertName(scheme, name, dto.shipTypes ?? []);
    return this.db.$transaction(async (tx) => {
      const c = await tx.company.create({ data: { ...companyData(this.withoutName(dto)), name, scheme }, select: COMPANY_SELECT });
      await this.log.record(actor, { action: 'company.create', entity: 'company', entityId: c.id, scheme, after: { name } }, tx);
      return companyView(c);
    });
  }

  async updateCompany(actor: Actor, id: string, dto: UpdateCompanyDto) {
    const before = assertInScheme(actor, await this.db.company.findUnique({ where: { id }, select: COMPANY_SELECT }));
    const name = dto.name?.trim();
    await this.assertShipTypes(before.scheme, dto.shipTypes);
    if (name && name !== before.name) await this.assertName(before.scheme, name, dto.shipTypes ?? before.shipTypes, id);
    return this.db.$transaction(async (tx) => {
      const c = await tx.company.update({ where: { id }, data: clean({ ...companyData(this.withoutName(dto)), name }), select: COMPANY_SELECT }).catch((e: unknown) => {
        if (isDuplicate(e)) throw new ConflictException('A company with this name and these ship types is already registered in this scheme.');
        throw e;
      });
      await this.log.record(actor, { action: 'company.update', entity: 'company', entityId: id, scheme: before.scheme, before: companyView(before) as Prisma.InputJsonValue, after: companyView(c) as Prisma.InputJsonValue }, tx);
      return companyView(c);
    });
  }

  private withoutName<T extends { name?: string }>({ name: _name, ...rest }: T) { return rest; }

  private async shipType(scheme: SchemeKey, code: string) {
    const t = await this.db.shipType.findUnique({ where: { scheme_code: { scheme, code } } });
    if (!t) throw new BadRequestException(`Unknown ship type "${code}".`);
    return t;
  }

  async createVessel(actor: Actor, scheme: SchemeKey, dto: CreateVesselDto) {
    const type = await this.shipType(scheme, dto.type);
    const ref = await this.freeRef(scheme, dto.type, dto.ref);
    if (!(await this.db.company.findFirst({ where: { id: dto.companyId, scheme } }))) throw new BadRequestException('That company is not in this scheme.');
    return this.db.$transaction(async (tx) => {
      const v = await tx.vessel.create({ data: { scheme, name: dto.name.trim(), ref, shipTypeId: type.id, companyId: dto.companyId, flag: dto.flag, built: dto.built, homePort: dto.homePort, owner: dto.owner?.trim() || null, invoiceEmails: lows(dto.invoiceEmails) ?? [] }, select: VESSEL_SELECT });
      await this.log.record(actor, { action: 'vessel.create', entity: 'vessel', entityId: v.id, scheme, after: { name: v.name, ref, type: dto.type, companyId: dto.companyId } }, tx);
      return v;
    });
  }

  /** The number as it is stored, once it is well formed and not in use. */
  private async freeRef(scheme: SchemeKey, type: string, given: string) {
    const ref = given.trim().toUpperCase();
    const problem = refProblem(scheme, scheme === 'inland' && type === 'terminal' ? 'terminal' : 'cargo', ref);
    if (problem) throw new BadRequestException(problem);
    if (await this.db.vessel.findUnique({ where: { scheme_ref: { scheme, ref } } })) throw new ConflictException('A ship or vessel with this number is already registered.');
    return ref;
  }

  async updateVessel(actor: Actor, id: string, dto: UpdateVesselDto) {
    const before = assertInScheme(actor, await this.db.vessel.findUnique({ where: { id }, select: VESSEL_SELECT }));
    const type = dto.type ? await this.shipType(before.scheme, dto.type) : undefined;
    if (dto.companyId && !(await this.db.company.findFirst({ where: { id: dto.companyId, scheme: before.scheme } }))) throw new BadRequestException('That company is not in this scheme.');
    const ref = dto.ref && dto.ref.trim().toUpperCase() !== before.ref ? await this.freeRef(before.scheme, dto.type ?? before.shipType.code, dto.ref) : undefined;
    const logged = (v: typeof before) => ({ name: v.name, ref: v.ref, type: v.shipType.code, companyId: v.companyId, flag: v.flag, built: v.built, homePort: v.homePort, owner: v.owner, active: v.active, invoiceEmails: v.invoiceEmails });
    return this.db.$transaction(async (tx) => {
      const v = await tx.vessel.update({
        where: { id }, select: VESSEL_SELECT,
        data: clean({
          name: dto.name?.trim(), ref, shipTypeId: type?.id, companyId: dto.companyId ?? undefined, flag: dto.flag, built: dto.built, homePort: dto.homePort,
          owner: typeof dto.owner === 'string' ? dto.owner.trim() || null : dto.owner, active: dto.active ?? undefined, invoiceEmails: lows(dto.invoiceEmails),
        }),
      });
      await this.log.record(actor, { action: 'vessel.update', entity: 'vessel', entityId: id, scheme: before.scheme, before: logged(before), after: logged(v) }, tx);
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

  async addCompanyContact(actor: Actor, companyId: string, dto: CreateCompanyContactDto) {
    const company = assertInScheme(actor, await this.db.company.findUnique({ where: { id: companyId }, select: { id: true, scheme: true } }));
    const email = low(dto.email) || null;
    if (email && (await this.db.clientContact.findFirst({ where: { companyId, email } }))) throw new ConflictException('This email address is already a contact here.');
    return this.db.$transaction(async (tx) => {
      // The first contact of a company is its main contact; naming another one moves the mark.
      const main = dto.main ?? (await tx.clientContact.count({ where: { companyId } })) === 0;
      if (main) await tx.clientContact.updateMany({ where: { companyId, main: true }, data: { main: false } });
      const c = await tx.clientContact.create({ data: { scheme: company.scheme, companyId, name: dto.name.trim(), role: dto.role?.trim() || null, email, phone: dto.phone?.trim() || null, main }, select: COMPANY_CONTACT_SELECT });
      await this.log.record(actor, { action: 'company.contact.add', entity: 'client_contact', entityId: c.id, scheme: company.scheme, after: { companyId, name: c.name, email } }, tx);
      return contactView(c);
    });
  }

  async updateCompanyContact(actor: Actor, id: string, dto: UpdateCompanyContactDto) {
    const before = assertInScheme(actor, await this.db.clientContact.findUnique({ where: { id } }));
    const email = dto.email === undefined ? undefined : low(dto.email) || null;
    if (email !== undefined && email !== before.email) {
      // The address is also how this person signs in to the portal.
      if (before.access !== 'None') throw new ConflictException('This person signs in to the client portal with this email address, so it cannot be changed here.');
      if (email && (await this.db.clientContact.findFirst({ where: { companyId: before.companyId, email } }))) throw new ConflictException('This email address is already a contact here.');
    }
    if (dto.main === false && before.main) throw new BadRequestException('Make another contact the main contact instead.');
    return this.db.$transaction(async (tx) => {
      if (dto.main && !before.main) {
        await tx.clientContact.updateMany({ where: { companyId: before.companyId, main: true }, data: { main: false } });
        // The main contact covers the whole fleet.
        await tx.clientContactVessel.deleteMany({ where: { contactId: id } });
      }
      const text = (v?: string | null) => (v === undefined ? undefined : v?.trim() || null);
      const c = await tx.clientContact.update({ where: { id }, data: clean({ name: dto.name?.trim(), role: text(dto.role), email, phone: text(dto.phone), ...(dto.main ? { main: true, allVessels: true } : {}) }), select: COMPANY_CONTACT_SELECT });
      const logged = (x: { name: string; role: string | null; email: string | null; phone: string | null; main: boolean }) => ({ name: x.name, role: x.role, email: x.email, phone: x.phone, main: x.main });
      await this.log.record(actor, { action: 'company.contact.update', entity: 'client_contact', entityId: id, scheme: before.scheme, before: logged(before), after: logged(c) }, tx);
      return contactView(c);
    });
  }

  async removeCompanyContact(actor: Actor, id: string) {
    const before = assertInScheme(actor, await this.db.clientContact.findUnique({ where: { id } }));
    if (before.access !== 'None') throw new ConflictException('This person has access to the client portal, so the contact cannot be removed here.');
    await this.db.$transaction(async (tx) => {
      await tx.clientContact.delete({ where: { id } });
      // Keep a main contact while any remain; it covers the whole fleet.
      if (before.main) {
        const next = await tx.clientContact.findFirst({ where: { companyId: before.companyId }, orderBy: { name: 'asc' } });
        if (next) {
          await tx.clientContactVessel.deleteMany({ where: { contactId: next.id } });
          await tx.clientContact.update({ where: { id: next.id }, data: { main: true, allVessels: true } });
        }
      }
      await this.log.record(actor, { action: 'company.contact.remove', entity: 'client_contact', entityId: id, scheme: before.scheme, before: { companyId: before.companyId, name: before.name, email: before.email } }, tx);
    });
    return { ok: true };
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
