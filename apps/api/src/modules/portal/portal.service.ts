import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { levelText, type SchemeKey } from '@gaf/checklist-schema';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { ClientActor, ClientWorkspace } from '../../auth/actor';
import type { TokenClaims } from '../../auth/token-verifier';
import { DatabaseService } from '../../database/database.service';
import { MailService } from '../../mail/mail.service';
import { staffWith } from '../../mail/recipients';
import { applicationNew, applicationReceived } from '../../mail/templates';
import { assertVesselInScope, inScope, vesselScope } from '../../auth/vessel-scope';
import { Prisma } from '../../generated/prisma/client';
import { isShipWaste, PROGRAMMES, sameTrack } from '../applications/programmes';
import { ClientAccounts } from './client-accounts';
import type {
  AddFilesDto, RegisterDto, Co2ReportDto, ContactDto, FileInfoDto, RequestAuditChangeDto, RespondFindingDto, SubmitApplicationDto, UpdateContactDto,
  UpdateOrganisationDto,
} from './portal.dto';
import { refProblem } from './vessel-ref';

/** Calendar date (date column) as YYYY-MM-DD. */
const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const todayUtc = () => { const n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())); };
const OPEN_APPLICATION = ['Submitted', 'InProgress', 'ActionNeeded'] as const;

interface FormSection { title: string; rows: [string, string][] }

/** The application form as shown, checked: at most 20 sections of at most 80 rows of two short texts. */
function checkForm(form: unknown[]): FormSection[] {
  const bad = () => new BadRequestException('form must be a list of { title, rows: [[label, value]] } sections.');
  return form.map((s) => {
    if (!s || typeof s !== 'object') throw bad();
    const { title, rows } = s as { title?: unknown; rows?: unknown };
    if (typeof title !== 'string' || title.length > 120 || !Array.isArray(rows) || rows.length > 80) throw bad();
    return {
      title,
      rows: rows.map((r) => {
        if (!Array.isArray(r) || r.length !== 2 || r.some((x) => typeof x !== 'string' || x.length > 2000)) throw bad();
        return [r[0] as string, r[1] as string] as [string, string];
      }),
    };
  });
}

/** What a client entered on the portal's sign-up form, as Supabase keeps it with the account. */
interface SignUpDetails { name: string; jobTitle?: string; phone?: string; organisation: { name: string; country?: string; website?: string; schemes: SchemeKey[] } }

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

/** The sign-up details from a token, or null when the account was not made on the portal's sign-up form. */
function signUpDetails(meta: Record<string, unknown>): SignUpDetails | null {
  if (meta.audience !== 'client') return null;
  const org = (meta.organisation && typeof meta.organisation === 'object' ? meta.organisation : {}) as Record<string, unknown>;
  const name = text(org.name, 120);
  if (!name || name.length < 2) return null;
  const schemes = (Array.isArray(org.schemes) ? org.schemes : []).filter((x): x is SchemeKey => x === 'sea' || x === 'inland');
  const person = text(meta.name, 120) ?? [text(meta.firstName, 60), text(meta.lastName, 60)].filter(Boolean).join(' ');
  return {
    name: person || 'Main contact', jobTitle: text(meta.jobTitle, 80), phone: text(meta.phone, 30),
    organisation: { name, country: text(org.country, 60), website: text(org.website, 120), schemes: [...new Set(schemes)] },
  };
}

/**
 * Client Portal records. Every method takes the client's company in one workspace and only ever reads or changes
 * records of that company. A record of another company answers 404, so ids of other companies cannot be probed.
 */
@Injectable()
export class PortalService {
  constructor(
    private readonly database: DatabaseService, private readonly auditLog: AuditLogService, private readonly accounts: ClientAccounts, private readonly mail: MailService,
  ) {}

  private get db() { return this.database.db; }

  /* ---------- sign-in ---------- */

  /**
   * The portal's sign-in step (email and password; no authenticator). In order:
   *  1. contacts Green Award invited with this email are linked to this sign-in and become Active;
   *  2. for each workspace chosen at sign-up where the person has no company yet, the company from the sign-up form
   *     is registered with them as its main contact, so they can apply straight away.
   * Answers which companies the person can open, and why a workspace could not be set up, if one could not.
   */
  async signIn(claims: TokenClaims) {
    const { sub: userId, email } = claims;
    if (email) {
      const invited = await this.db.clientContact.findMany({ where: { email, access: 'Invited', userId: null } });
      for (const c of invited) {
        // A sign-in already linked in this workspace keeps its company; the invitation stays open.
        const taken = await this.db.clientContact.findFirst({ where: { scheme: c.scheme, userId } });
        if (taken) continue;
        await this.db.$transaction(async (tx) => {
          await tx.clientContact.update({ where: { id: c.id }, data: { userId, access: 'Active' } });
          await this.auditLog.record({ userId }, { action: 'portal.accept-invite', entity: 'client_contact', entityId: c.id, scheme: c.scheme }, tx);
        });
      }
    }
    const signUp = signUpDetails(claims.meta);
    const problems: { scheme: SchemeKey; message: string }[] = [];
    for (const scheme of signUp?.organisation.schemes ?? []) {
      const res = await this.ensureCompany(claims, scheme);
      if ('problem' in res) problems.push({ scheme, message: res.problem });
    }
    await this.db.clientContact.updateMany({ where: { userId, access: 'Active' }, data: { lastSignIn: new Date() } });
    return { ...(await this.me(userId, email)), problems };
  }

  /**
   * The person's company in a workspace. When they have none yet, registers the company from their sign-up form
   * with them as main contact. Never attaches them to a company that is already registered: that would show a
   * stranger its records. Green Award adds people to an existing company (an invitation).
   */
  async ensureCompany(claims: TokenClaims, scheme: SchemeKey): Promise<ClientWorkspace | { problem: string }> {
    const userId = claims.sub;
    const own = await this.db.clientContact.findFirst({ where: { scheme, userId }, include: { company: { select: { name: true } } } });
    if (own?.access === 'Active') return { scheme, companyId: own.companyId, companyName: own.company.name, contactId: own.id };
    if (own?.access === 'Requested') return { problem: `${own.company.name} was already registered with Green Award. Green Award is checking your access and will email you.` };
    if (own) return { problem: 'Your portal access for this workspace has been switched off. Contact Green Award.' };

    const signUp = signUpDetails(claims.meta);
    if (!signUp || !claims.email) return { problem: 'Your account has no company details. Contact Green Award to be added to your company.' };
    const name = signUp.organisation.name;
    const where = scheme === 'sea' ? 'Seagoing' : 'Inland';
    const clash = { problem: `${name} is already registered with Green Award (${where}). Ask a colleague who uses the portal, or Green Award, to add you.` };
    if (await this.db.company.findFirst({ where: { scheme, name }, orderBy: { state: 'asc' } })) return clash;

    try {
      return await this.db.$transaction(async (tx) => {
        const company = await tx.company.create({
          data: { scheme, name, country: signUp.organisation.country, website: signUp.organisation.website, email: claims.email, phone: signUp.phone },
        });
        const contact = await tx.clientContact.create({
          data: { scheme, companyId: company.id, userId, name: signUp.name, role: signUp.jobTitle, email: claims.email!, phone: signUp.phone, main: true, access: 'Active' },
        });
        await this.auditLog.record({ userId }, { action: 'portal.register-company', entity: 'company', entityId: company.id, scheme, after: { name, contact: signUp.name, email: claims.email } }, tx);
        return { scheme, companyId: company.id, companyName: company.name, contactId: contact.id };
      });
    } catch (e) {
      // Registered at the same moment by someone else.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return clash;
      throw e;
    }
  }

  async me(userId: string, email: string | undefined) {
    const contacts = await this.db.clientContact.findMany({
      where: { userId, access: 'Active' }, orderBy: { scheme: 'asc' },
      select: { id: true, scheme: true, name: true, role: true, main: true, company: { select: { id: true, name: true } } },
    });
    return {
      email: email ?? null,
      name: contacts[0]?.name ?? null,
      workspaces: contacts.map((c) => ({ scheme: c.scheme, company: c.company, contact: { id: c.id, name: c.name, role: c.role, main: c.main } })),
    };
  }

  /* ---------- registration ---------- */

  /**
   * Register your ship or vessel, with no account yet: creates the sign-in (Supabase emails a confirmation link),
   * the company with the person as main contact, the ship and the application, so Green Award has the application
   * straight away. Everything that can be checked without an account is checked first.
   *
   * A company name already registered in the workspace is never opened to the new sign-in: the application is
   * filed with that company and the person waits as a Requested contact until Green Award checks them.
   */
  async register(scheme: SchemeKey, dto: RegisterDto) {
    const app = dto.application;
    if (!PROGRAMMES[scheme].includes(app.programme)) throw new BadRequestException(`programme must be one of: ${PROGRAMMES[scheme].join(', ')}`);
    const form = checkForm(app.form);
    const v = app.vessel;
    if (v.id) throw new BadRequestException('A new registration names a new vessel, not one from an account.');
    if (!v.name || !v.ref || !v.type) throw new BadRequestException('vessel needs a name, ref and type.');
    const ref = v.ref.trim().toUpperCase();
    const problem = refProblem(scheme, app.programme, ref);
    if (problem) throw new BadRequestException(problem);
    if (!(await this.db.shipType.findUnique({ where: { scheme_code: { scheme, code: v.type } } }))) throw new BadRequestException(`Unknown ship type "${v.type}" for this workspace.`);
    if (await this.db.vessel.findUnique({ where: { scheme_ref: { scheme, ref } } })) {
      throw new ConflictException(`${scheme === 'sea' ? 'This IMO number' : 'This number'} is already registered with Green Award. If the ship is yours, log in to see it, or contact Green Award.`);
    }

    const email = dto.account.email.trim().toLowerCase();
    const person = `${dto.account.firstName.trim()} ${dto.account.lastName.trim()}`;
    const companyName = dto.company.name.trim();
    const { userId } = await this.accounts.create(email, dto.account.password, {
      audience: 'client', name: person, firstName: dto.account.firstName.trim(), lastName: dto.account.lastName.trim(),
      jobTitle: dto.account.jobTitle?.trim() || undefined, phone: dto.account.phone?.trim() || undefined,
      organisation: { name: companyName, country: dto.company.country?.trim() || undefined, website: dto.company.website?.trim() || undefined, schemes: [scheme] },
    });

    return this.db.$transaction(async (tx) => {
      const existing = await tx.company.findFirst({ where: { scheme, name: companyName }, orderBy: { state: 'asc' } });
      let w: ClientWorkspace;
      if (!existing) {
        const { name: _n, ...details } = dto.company;
        const tidy = Object.fromEntries(Object.entries(details).map(([k, x]) => [k, typeof x === 'string' ? x.trim() || null : x]));
        const company = await tx.company.create({
          data: { ...tidy, scheme, name: companyName, email: (tidy.email as string | null)?.toLowerCase() ?? email, invoiceEmail: (tidy.invoiceEmail as string | null)?.toLowerCase() ?? null },
        });
        const contact = await tx.clientContact.create({
          data: { scheme, companyId: company.id, userId, name: person, role: dto.account.jobTitle?.trim() || null, email, phone: dto.account.phone?.trim() || null, main: true, access: 'Active' },
        });
        w = { scheme, companyId: company.id, companyName, contactId: contact.id };
      } else {
        const known = await tx.clientContact.findUnique({ where: { companyId_email: { companyId: existing.id, email } } });
        // An invitation is linked at sign-in, once the email is confirmed. Anyone else waits for Green Award.
        const contact = known
          ? (known.access === 'None' && !known.userId ? await tx.clientContact.update({ where: { id: known.id }, data: { userId, access: 'Requested' } }) : known)
          : await tx.clientContact.create({ data: { scheme, companyId: existing.id, userId, name: person, role: dto.account.jobTitle?.trim() || null, email, phone: dto.account.phone?.trim() || null, access: 'Requested' } });
        w = { scheme, companyId: existing.id, companyName, contactId: contact.id };
      }

      const vessel = await this.resolveVessel(tx, w, app);
      const officeNeeded = await this.officeNeeded(tx, w, app.programme);
      const appRef = await this.nextRef(tx, scheme);
      const created = await tx.application.create({
        data: {
          scheme, ref: appRef, companyId: w.companyId, vesselId: vessel.id, programme: app.programme, officeNeeded, stage: 1,
          answers: app.answers as Prisma.InputJsonObject, form: form as unknown as Prisma.InputJsonArray,
          contactName: app.contactName ?? person, submittedBy: userId,
          steps: { create: { step: 0, doneOn: todayUtc(), doneBy: userId } },
        },
      });
      await this.addDocuments(tx, { userId }, w, { applicationId: created.id }, app.files);
      await this.auditLog.record({ userId }, {
        action: 'portal.register', entity: 'application', entityId: created.id, scheme,
        after: { ref: appRef, vessel: vessel.name, company: companyName, newCompany: !existing, email },
      }, tx);
      return { email, ref: appRef, company: companyName, access: existing ? 'Requested' as const : 'Active' as const, vessel, officeNeeded, submitted: created.submittedAt };
    }).then(async ({ vessel, officeNeeded, submitted, ...answer }) => {
      await this.mailReceived({
        scheme, to: email, name: person, ref: answer.ref, ship: vessel.name, shipRef: vessel.ref, company: companyName, programme: app.programme, received: submitted,
        officeNeeded, files: app.files?.length ?? 0, newAccount: true, accessRequested: answer.access === 'Requested', newCompany: answer.access === 'Active',
      });
      return answer;
    });
  }

  /**
   * After an application is saved: the applicant gets what was received and what happens next; the staff who decide
   * applications in the workspace get an alert. Emails never undo the application (MailService logs a failure).
   */
  private async mailReceived(p: {
    scheme: SchemeKey; to?: string; name: string; ref: string; ship: string; shipRef: string; company: string; programme: string; received: Date;
    officeNeeded: boolean; files: number; newAccount: boolean; accessRequested: boolean; newCompany: boolean;
  }) {
    const received = ymd(p.received)!;
    if (p.to) await this.mail.send(applicationReceived({ ...p, to: p.to, received }));
    const staff = await staffWith(this.db, p.scheme, 'applications.decide');
    if (staff.length) {
      await this.mail.send(applicationNew({
        to: staff.map((s) => s.email), scheme: p.scheme, ref: p.ref, ship: p.ship, shipRef: p.shipRef, company: p.company, contact: p.name, email: p.to ?? '–', programme: p.programme,
        newCompany: p.newCompany, unverified: p.accessRequested, url: `${this.mail.consoleUrl}/${p.scheme}/applications/`,
      }));
    }
  }

  /* ---------- reading ---------- */

  /** Everything the portal shows for one workspace, in one answer. */
  async workspace(w: ClientWorkspace) {
    const company = { companyId: w.companyId };
    // A contact limited to some vessels sees only those, and nothing that is only about the company (office certificate, company invoices).
    const scope = await vesselScope(this.db, w.contactId);
    const own = scope ? { vesselId: { in: scope } } : {};
    const [org, vessels, applications, audits, certificates, invoices, co2] = await Promise.all([
      this.organisation(w),
      this.db.vessel.findMany({
        where: { ...company, ...(scope ? { id: { in: scope } } : {}) }, orderBy: { name: 'asc' },
        select: { id: true, name: true, ref: true, flag: true, built: true, homePort: true, details: true, shipType: { select: { code: true, name: true } } },
      }),
      this.db.application.findMany({
        where: { ...company, ...own }, orderBy: { submittedAt: 'desc' },
        include: { steps: { orderBy: { step: 'asc' } }, documents: { select: { id: true, name: true, size: true, createdAt: true, storageKey: true } } },
      }),
      this.db.audit.findMany({
        where: { vessel: company, ...own }, orderBy: { plannedDate: 'desc' },
        include: { auditType: { select: { code: true, name: true, scope: true } } },
      }),
      this.db.certificate.findMany({ where: { ...company, ...own }, orderBy: { expiresOn: 'desc' } }),
      this.db.invoice.findMany({ where: { ...company, ...own, status: { not: 'Cancelled' } }, orderBy: { issuedOn: 'desc' } }),
      this.db.co2Report.findMany({ where: { ...company, ...own }, orderBy: [{ period: 'desc' }] }),
    ]);

    // Findings of the audits above: looked up by audit id rather than through a nested filter.
    const findings = audits.length ? await this.db.finding.findMany({
      where: { auditId: { in: audits.map((x) => x.id) } }, orderBy: { createdAt: 'desc' },
      include: { audit: { select: { id: true, ref: true, vesselId: true } }, documents: { select: { id: true, name: true } } },
    }) : [];
    const auditors = [...new Set(audits.map((a) => a.auditorUserId).filter((x): x is string => !!x))];
    const names = new Map((await this.db.staff.findMany({ where: { userId: { in: auditors } }, select: { userId: true, name: true } })).map((s) => [s.userId, s.name]));
    const today = todayUtc();

    return {
      scheme: w.scheme,
      organisation: org,
      vessels: vessels.map((v) => ({ ...v, type: v.shipType.code, typeName: v.shipType.name, shipType: undefined })),
      applications: applications.map((a) => ({
        id: a.id, ref: a.ref, vesselId: a.vesselId, programme: a.programme, status: a.status, stage: a.stage, officeNeeded: a.officeNeeded,
        submitted: ymd(a.submittedAt), contactName: a.contactName, note: a.note, form: a.form,
        steps: a.steps.map((s) => ({ step: s.step, date: ymd(s.doneOn), note: s.note })),
        files: a.documents.map((d) => ({ id: d.id, name: d.name, size: d.size, added: ymd(d.createdAt), uploaded: !!d.storageKey })),
      })),
      audits: audits.map((a) => ({
        id: a.id, ref: a.ref, vesselId: a.vesselId, applicationId: a.applicationId, kind: a.auditType.name, scope: a.auditType.scope,
        date: ymd(a.plannedDate), days: a.days, place: a.place, status: a.status, confirmation: a.confirmation,
        request: a.requestedDate ? { date: ymd(a.requestedDate), note: a.requestNote } : null,
        person: (a.auditorUserId && names.get(a.auditorUserId)) || null,
        // The score is shown once Green Award has approved the audit.
        score: a.status === 'Approved' ? a.score : null,
        canAnswer: a.status === 'Planned' && a.plannedDate > today,
      })),
      findings: findings.map((f) => ({
        id: f.id, auditId: f.audit.id, auditRef: f.audit.ref, vesselId: f.audit.vesselId, severity: f.severity, text: f.text,
        due: ymd(f.dueDate), status: f.status, closedNote: f.closedNote,
        response: f.response ? { text: f.response, date: ymd(f.respondedAt), files: f.documents.map((d) => d.name) } : null,
      })),
      certificates: certificates.map((c) => ({
        id: c.id, number: c.number, scope: c.scope, vesselId: c.vesselId, issued: ymd(c.issuedOn), expires: ymd(c.expiresOn),
        nextSurvey: ymd(c.nextSurveyOn), withdrawn: !!c.withdrawnAt,
        // The certification record: level and how long it is valid (an extension moves the end date).
        level: levelText(c.level, c.platinum) || null, ghgLabel: c.ghgLabel, intermediate: c.intermediate, version: c.version, extendedTo: ymd(c.extendedTo),
        validUntil: ymd(c.extendedTo && c.extendedTo > c.expiresOn ? c.extendedTo : c.expiresOn),
      })),
      invoices: invoices.map((i) => ({
        id: i.id, number: i.number, vesselId: i.vesselId, applicationId: i.applicationId, date: ymd(i.issuedOn), due: ymd(i.dueOn),
        text: i.description, amount: Number(i.amount), currency: i.currency, status: i.status, paid: ymd(i.paidOn),
      })),
      co2: co2.map((r) => ({
        id: r.id, vesselId: r.vesselId, period: r.period, fuel: r.fuel, fuelTonnes: Number(r.fuelTonnes), distance: Number(r.distance),
        co2Tonnes: Number(r.co2Tonnes), status: r.status, label: r.label,
      })),
    };
  }

  async organisation(w: ClientWorkspace) {
    const c = await this.db.company.findUniqueOrThrow({
      where: { id: w.companyId },
      include: { contacts: { orderBy: [{ main: 'desc' }, { name: 'asc' }], select: { id: true, name: true, role: true, email: true, phone: true, main: true, access: true, allVessels: true, vessels: { select: { vesselId: true } } } } },
    });
    return {
      id: c.id, name: c.name, country: c.country, address: c.address, postalAddress: c.postalAddress, invoiceAddress: c.invoiceAddress,
      invoiceEmail: c.invoiceEmail, vat: c.vat, registration: c.registration, imoNumber: c.imoNumber, website: c.website, phone: c.phone, email: c.email,
      contacts: c.contacts.map(({ vessels, ...x }) => ({ ...x, email: x.email ?? '', vesselIds: vessels.map((v) => v.vesselId) })),
    };
  }

  /* ---------- applications ---------- */

  async submitApplication(client: Pick<ClientActor, 'userId' | 'email'>, w: ClientWorkspace, dto: SubmitApplicationDto) {
    const scheme = w.scheme;
    if (!PROGRAMMES[scheme].includes(dto.programme)) {
      throw new BadRequestException(`programme must be one of: ${PROGRAMMES[scheme].join(', ')}`);
    }
    const form = checkForm(dto.form);

    return this.db.$transaction(async (tx) => {
      const vessel = await this.resolveVessel(tx, w, dto);
      const open = await tx.application.findFirst({ where: { vesselId: vessel.id, status: { in: [...OPEN_APPLICATION] }, programme: sameTrack(dto.programme) }, select: { ref: true } });
      if (open) throw new ConflictException(`${vessel.name} already has ${isShipWaste(dto.programme) ? 'a Ship Waste module application' : 'an application'} in progress (${open.ref}).`);
      const certified = await tx.certificate.findFirst({ where: { vesselId: vessel.id, withdrawnAt: null, expiresOn: { gt: todayUtc() } }, select: { number: true, expiresOn: true } });
      if (certified) {
        throw new ConflictException(isShipWaste(dto.programme)
          ? `${vessel.name} is Green Award certified (${certified.number}), so it does not need a Ship Waste module application or an extra verification. Contact Green Award for more information.`
          : scheme === 'inland'
            ? `${vessel.name} is already certified (${certified.number}). Inland vessels apply again every 3 years: send the new application once this certificate has expired, on ${ymd(certified.expiresOn)}.`
            : `${vessel.name} is already certified (${certified.number}). Green Award plans the renewal with you.`);
      }

      const officeNeeded = await this.officeNeeded(tx, w, dto.programme);

      const ref = await this.nextRef(tx, scheme);
      const app = await tx.application.create({
        data: {
          // Step 0 (the application form) is done; step 1 (Green Award's first review) is under way.
          scheme, ref, companyId: w.companyId, vesselId: vessel.id, programme: dto.programme, officeNeeded, stage: 1,
          answers: dto.answers as Prisma.InputJsonObject, form: form as unknown as Prisma.InputJsonArray,
          contactName: dto.contactName, submittedBy: client.userId,
          steps: { create: { step: 0, doneOn: todayUtc(), doneBy: client.userId } },
        },
      });
      const documents = await this.addDocuments(tx, client, w, { applicationId: app.id }, dto.files);
      await this.auditLog.record({ userId: client.userId }, { action: 'portal.apply', entity: 'application', entityId: app.id, scheme, after: { ref, vessel: vessel.name, programme: dto.programme } }, tx);
      return { answer: { id: app.id, ref, vesselId: vessel.id, officeNeeded, documents }, vessel, submitted: app.submittedAt };
    }).then(async ({ answer, vessel, submitted }) => {
      await this.mailReceived({
        scheme, to: client.email, name: dto.contactName?.trim() || w.companyName, ref: answer.ref, ship: vessel.name, shipRef: vessel.ref, company: w.companyName,
        programme: dto.programme, received: submitted, officeNeeded: answer.officeNeeded, files: dto.files?.length ?? 0, newAccount: false, accessRequested: false, newCompany: false,
      });
      return answer;
    });
  }

  /** Seagoing certification: the office audit is part of the application unless the company holds a valid office certificate. */
  private async officeNeeded(tx: Prisma.TransactionClient, w: ClientWorkspace, programme: string) {
    if (w.scheme !== 'sea' || isShipWaste(programme)) return false;
    return !(await tx.certificate.findFirst({ where: { companyId: w.companyId, scope: 'office', withdrawnAt: null, expiresOn: { gt: todayUtc() } } }));
  }

  /** The vessel named in an application: one of the company's own, or a new one added to its account. */
  private async resolveVessel(tx: Prisma.TransactionClient, w: ClientWorkspace, dto: SubmitApplicationDto) {
    const v = dto.vessel;
    const scope = await vesselScope(tx, w.contactId);
    if (v.id) {
      const own = await tx.vessel.findFirst({ where: { id: v.id, companyId: w.companyId } });
      if (!own) throw new NotFoundException('This vessel is not in your account.');
      assertVesselInScope(scope, own.id);
      return own;
    }
    if (scope) throw new ForbiddenException('Your account covers only some of the company\'s vessels, so it cannot add a new one. Ask your company\'s main contact or Green Award.');
    if (!v.name || !v.ref || !v.type) throw new BadRequestException('vessel needs an id, or a name, ref and type.');
    const ref = v.ref.trim().toUpperCase();
    const problem = refProblem(w.scheme, dto.programme, ref);
    if (problem) throw new BadRequestException(problem);
    const shipType = await tx.shipType.findUnique({ where: { scheme_code: { scheme: w.scheme, code: v.type } } });
    if (!shipType) throw new BadRequestException(`Unknown ship type "${v.type}" for this workspace.`);

    const existing = await tx.vessel.findUnique({ where: { scheme_ref: { scheme: w.scheme, ref } } });
    if (existing) {
      if (existing.companyId === w.companyId) return existing;
      throw new ConflictException('This number is registered to another company. Contact Green Award if the vessel has changed hands.');
    }
    return tx.vessel.create({
      data: {
        scheme: w.scheme, companyId: w.companyId, name: v.name.trim(), ref, shipTypeId: shipType.id, flag: v.flag?.trim() || null,
        built: v.built, homePort: v.homePort?.trim() || null, details: v.details as Prisma.InputJsonObject | undefined,
      },
    });
  }

  /** APP-S-1044 or APP-I-0320: one more than the highest number so far in the workspace. */
  private async nextRef(tx: Prisma.TransactionClient, scheme: SchemeKey) {
    const prefix = `APP-${scheme === 'sea' ? 'S' : 'I'}-`;
    const refs = await tx.application.findMany({ where: { ref: { startsWith: prefix } }, select: { ref: true } });
    const max = refs.reduce((m, r) => Math.max(m, Number(r.ref.slice(prefix.length)) || 0), 0);
    return `${prefix}${String(max + 1).padStart(4, '0')}`;
  }

  async addApplicationFiles(client: ClientActor, w: ClientWorkspace, id: string, dto: AddFilesDto) {
    const app = await this.db.application.findFirst({ where: { id, companyId: w.companyId, vesselId: inScope(await vesselScope(this.db, w.contactId)) } });
    if (!app) throw new NotFoundException();
    if (!(OPEN_APPLICATION as readonly string[]).includes(app.status)) throw new ConflictException('Files can only be added while the application is open.');
    return this.db.$transaction(async (tx) => {
      const added = await this.addDocuments(tx, client, w, { applicationId: id }, dto.files);
      await this.auditLog.record({ userId: client.userId }, { action: 'portal.add-files', entity: 'application', entityId: id, scheme: w.scheme, after: { files: dto.files.map((f) => f.name) } }, tx);
      return { added: added.length, documents: added };
    });
  }

  private async addDocuments(tx: Prisma.TransactionClient, client: Pick<ClientActor, 'userId'>, w: ClientWorkspace, parent: { applicationId?: string; findingId?: string }, files: FileInfoDto[] = []) {
    // Only the details are recorded here; the client then uploads each file's content to its id (files/documents.controller.ts).
    if (!files.length) return [];
    return tx.document.createManyAndReturn({
      data: files.map((f) => ({ scheme: w.scheme, companyId: w.companyId, ...parent, name: f.name, size: f.size, contentType: f.contentType, uploadedBy: client.userId })),
      select: { id: true, name: true },
    });
  }

  /* ---------- audits and findings ---------- */

  private async ownAudit(w: ClientWorkspace, id: string) {
    const audit = await this.db.audit.findFirst({ where: { id, vessel: { companyId: w.companyId }, vesselId: inScope(await vesselScope(this.db, w.contactId)) } });
    if (!audit) throw new NotFoundException();
    if (audit.status !== 'Planned' || audit.plannedDate <= todayUtc()) throw new ConflictException('This audit can no longer be changed from the portal. Contact Green Award.');
    return audit;
  }

  async confirmAudit(client: ClientActor, w: ClientWorkspace, id: string) {
    const audit = await this.ownAudit(w, id);
    if (audit.confirmation !== 'Proposed') throw new ConflictException(audit.confirmation === 'Confirmed' ? 'This date is already confirmed.' : 'You asked for another date. Green Award will propose a new one.');
    return this.db.$transaction(async (tx) => {
      await tx.audit.update({ where: { id }, data: { confirmation: 'Confirmed', confirmedAt: new Date() } });
      await this.auditLog.record({ userId: client.userId }, { action: 'portal.confirm-audit', entity: 'audit', entityId: id, scheme: w.scheme, after: { date: ymd(audit.plannedDate) } }, tx);
      return { id, confirmation: 'Confirmed' };
    });
  }

  async requestAuditChange(client: ClientActor, w: ClientWorkspace, id: string, dto: RequestAuditChangeDto) {
    const audit = await this.ownAudit(w, id);
    const date = new Date(`${dto.date}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date <= todayUtc()) throw new BadRequestException('The date you ask for must be after today.');
    if (ymd(date) === ymd(audit.plannedDate)) throw new BadRequestException('This is the date already planned.');
    return this.db.$transaction(async (tx) => {
      await tx.audit.update({ where: { id }, data: { confirmation: 'ChangeRequested', requestedDate: date, requestNote: dto.note.trim(), confirmedAt: null } });
      await this.auditLog.record({ userId: client.userId }, {
        action: 'portal.request-audit-change', entity: 'audit', entityId: id, scheme: w.scheme, before: { date: ymd(audit.plannedDate) }, after: { date: dto.date, note: dto.note },
      }, tx);
      return { id, confirmation: 'ChangeRequested' };
    });
  }

  async respondFinding(client: ClientActor, w: ClientWorkspace, id: string, dto: RespondFindingDto) {
    const finding = await this.db.finding.findFirst({ where: { id, audit: { vessel: { companyId: w.companyId }, vesselId: inScope(await vesselScope(this.db, w.contactId)) } } });
    if (!finding) throw new NotFoundException();
    if (finding.status === 'Closed') throw new ConflictException('This finding is closed.');
    return this.db.$transaction(async (tx) => {
      await tx.finding.update({ where: { id }, data: { status: 'Responded', response: dto.text.trim(), respondedAt: new Date(), respondedBy: client.userId } });
      const documents = await this.addDocuments(tx, client, w, { findingId: id }, dto.files);
      await this.auditLog.record({ userId: client.userId }, { action: 'portal.respond-finding', entity: 'finding', entityId: id, scheme: w.scheme, after: { text: dto.text } }, tx);
      return { id, status: 'Responded', documents };
    });
  }

  /* ---------- CO2 ---------- */

  async addCo2Report(client: ClientActor, w: ClientWorkspace, dto: Co2ReportDto) {
    const vessel = await this.db.vessel.findFirst({ where: { id: dto.vesselId, companyId: w.companyId } });
    if (!vessel) throw new NotFoundException('This vessel is not in your account.');
    assertVesselInScope(await vesselScope(this.db, w.contactId), vessel.id);
    try {
      return await this.db.$transaction(async (tx) => {
        const r = await tx.co2Report.create({
          data: {
            scheme: w.scheme, companyId: w.companyId, vesselId: vessel.id, period: dto.period, fuel: dto.fuel.trim(),
            fuelTonnes: dto.fuelTonnes, distance: dto.distance, co2Tonnes: dto.co2Tonnes, submittedBy: client.userId,
          },
        });
        await this.auditLog.record({ userId: client.userId }, { action: 'portal.co2-report', entity: 'co2_report', entityId: r.id, scheme: w.scheme, after: { vessel: vessel.name, period: dto.period } }, tx);
        return { id: r.id };
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException(`${vessel.name} already has a report for ${dto.period}.`);
      throw e;
    }
  }

  /* ---------- organisation ---------- */

  async updateOrganisation(client: ClientActor, w: ClientWorkspace, dto: UpdateOrganisationDto) {
    await this.assertWholeFleet(w);
    const before = await this.organisation(w);
    const data = Object.fromEntries(Object.entries(dto).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v]));
    if (typeof data.invoiceEmail === 'string') data.invoiceEmail = data.invoiceEmail.toLowerCase();
    if (typeof data.email === 'string') data.email = data.email.toLowerCase();
    await this.db.$transaction(async (tx) => {
      await tx.company.update({ where: { id: w.companyId }, data });
      const changed = Object.fromEntries(Object.keys(data).map((k) => [k, (before as Record<string, unknown>)[k] ?? null]));
      await this.auditLog.record({ userId: client.userId }, { action: 'portal.update-organisation', entity: 'company', entityId: w.companyId, scheme: w.scheme, before: changed as Prisma.InputJsonObject, after: data as Prisma.InputJsonObject }, tx);
    });
    return this.organisation(w);
  }

  /** Company details and contacts are kept by contacts who cover the whole fleet, not by those limited to some vessels. */
  private async assertWholeFleet(w: ClientWorkspace) {
    if (await vesselScope(this.db, w.contactId)) throw new ForbiddenException('Your account covers only some of the company\'s vessels. Ask your company\'s main contact to change company details.');
  }

  async addContact(client: ClientActor, w: ClientWorkspace, dto: ContactDto) {
    await this.assertWholeFleet(w);
    const email = dto.email.trim().toLowerCase();
    if (await this.db.clientContact.findFirst({ where: { companyId: w.companyId, email } })) throw new ConflictException('This email is already a contact.');
    return this.db.$transaction(async (tx) => {
      // Portal access is given by Green Award; a contact added here is a contact only.
      const c = await tx.clientContact.create({ data: { scheme: w.scheme, companyId: w.companyId, name: dto.name.trim(), role: dto.role?.trim() || null, email, phone: dto.phone?.trim() || null } });
      await this.auditLog.record({ userId: client.userId }, { action: 'portal.add-contact', entity: 'client_contact', entityId: c.id, scheme: w.scheme, after: { name: c.name, email } }, tx);
      return { id: c.id };
    });
  }

  async updateContact(client: ClientActor, w: ClientWorkspace, id: string, dto: UpdateContactDto) {
    await this.assertWholeFleet(w);
    const c = await this.db.clientContact.findFirst({ where: { id, companyId: w.companyId } });
    if (!c) throw new NotFoundException();
    if (dto.main === false) throw new BadRequestException('Make another contact the main contact instead.');
    return this.db.$transaction(async (tx) => {
      if (dto.main && !c.main) {
        await tx.clientContact.updateMany({ where: { companyId: w.companyId, main: true }, data: { main: false } });
        // The main contact covers the whole fleet.
        await tx.clientContactVessel.deleteMany({ where: { contactId: id } });
      }
      await tx.clientContact.update({
        where: { id },
        data: { name: dto.name?.trim(), role: dto.role === undefined ? undefined : dto.role.trim() || null, phone: dto.phone === undefined ? undefined : dto.phone.trim() || null, main: dto.main, ...(dto.main ? { allVessels: true } : {}) },
      });
      await this.auditLog.record({ userId: client.userId }, { action: 'portal.update-contact', entity: 'client_contact', entityId: id, scheme: w.scheme, before: { name: c.name, role: c.role, phone: c.phone, main: c.main }, after: { ...dto } }, tx);
      return { id };
    });
  }

  async removeContact(client: ClientActor, w: ClientWorkspace, id: string) {
    await this.assertWholeFleet(w);
    const c = await this.db.clientContact.findFirst({ where: { id, companyId: w.companyId } });
    if (!c) throw new NotFoundException();
    if (c.id === w.contactId) throw new ForbiddenException('You cannot remove yourself.');
    if (c.main) throw new ConflictException('Make another contact the main contact first.');
    if (c.access !== 'None') throw new ConflictException('This contact has portal access. Ask Green Award to remove it.');
    await this.db.$transaction(async (tx) => {
      await tx.clientContact.delete({ where: { id } });
      await this.auditLog.record({ userId: client.userId }, { action: 'portal.remove-contact', entity: 'client_contact', entityId: id, scheme: w.scheme, before: { name: c.name, email: c.email } }, tx);
    });
    return { id };
  }
}
