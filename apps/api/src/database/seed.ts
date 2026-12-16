import { randomUUID } from 'node:crypto';
import { elKey, makeIndex, type ChecklistData, type SchemeKey } from '@gaf/checklist-schema';
import { limitsFor } from '@gaf/scoring-engine';
import type { PrismaClient } from '../generated/prisma/client';
import { AUDIT_TYPES, CHECKLISTS, SAMPLE_CLIENTS, SAMPLE_COMPANY_DETAILS, SAMPLE_VESSEL_CONTACTS, SAMPLE_VESSELS, SHIP_TYPES, type ClientSeed } from './reference-data';

export interface SeedResult {
  seeded: boolean;
  counts?: Record<string, number>;
}

const SCHEMES: SchemeKey[] = ['sea', 'inland'];

/** A calendar date `n` days from today (UTC midnight, as stored in date columns). */
function fromToday(n: number): Date {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n));
}

/**
 * Fills an empty database with GAF's checklist content, the reference lists and the sample register.
 * Does nothing when checklists already exist, so running it twice is safe.
 */
export async function seedDatabase(prisma: PrismaClient, data: ChecklistData, opts: { sample?: boolean } = {}): Promise<SeedResult> {
  if ((await prisma.checklist.count()) > 0) return { seeded: false };
  const sample = opts.sample ?? true;

  const counts = await prisma.$transaction(async (tx) => {
    const c: Record<string, number> = {};
    const add = (k: string, n: number) => { c[k] = (c[k] ?? 0) + n; };

    for (const scheme of SCHEMES) {
      const bank = data[scheme];
      const sections = 'sections' in bank ? bank.sections : [];

      // Reference lists
      // A migration may have added some ship types already (20261209000000_registration); keep those.
      const existingTypes = await tx.shipType.findMany({ where: { scheme }, select: { id: true, code: true } });
      const shipTypeId = new Map(SHIP_TYPES[scheme].map((t) => [t.code, existingTypes.find((x) => x.code === t.code)?.id ?? randomUUID()]));
      const auditTypeId = new Map(AUDIT_TYPES[scheme].map((t) => [t.code, randomUUID()]));
      const newTypes = SHIP_TYPES[scheme].filter((t) => !existingTypes.some((x) => x.code === t.code));
      add('shipTypes', (await tx.shipType.createMany({ data: newTypes.map((t) => ({ id: shipTypeId.get(t.code)!, scheme, code: t.code, name: t.name, note: t.note })) })).count + existingTypes.length);
      add('auditTypes', (await tx.auditType.createMany({ data: AUDIT_TYPES[scheme].map((t) => ({ id: auditTypeId.get(t.code)!, scheme, ...t })) })).count);

      // Question bank: sections, elements, questions
      const sectionId = new Map(sections.map((s) => [s.key, randomUUID()]));
      add('sections', (await tx.section.createMany({ data: sections.map((s) => ({ id: sectionId.get(s.key)!, scheme, scope: s.scope, type: s.type, code: s.code, name: s.name })) })).count);

      // Inland elements carry no scope or type in the file; take them from their questions.
      const elementId = new Map<string, string>();
      const elementRows = bank.elements.map((e) => {
        const q = bank.questions.find((x) => elKey(x) === e.key);
        const scope = e.scope ?? q?.scope ?? 'ship';
        const type = e.type ?? q?.type ?? 'ranking';
        const id = randomUUID();
        elementId.set(e.key, id);
        const sec = e.section ? sectionId.get(`${scope}|${type}|${e.section}`) : undefined;
        return { id, scheme, scope, type, code: e.code, name: e.name, sectionId: sec, roles: e.roles ?? [], maxPoints: e.max, minPoints: e.min };
      });
      add('elements', (await tx.element.createMany({ data: elementRows })).count);

      const questionId = new Map(bank.questions.map((q) => [q.id, randomUUID()]));
      add('questions', (await tx.question.createMany({
        data: bank.questions.map((q) => {
          const el = elementId.get(elKey(q));
          if (!el) throw new Error(`Question ${q.id} has no element ${elKey(q)} in the data file.`);
          return {
            id: questionId.get(q.id)!, scheme, key: q.id, code: q.code, scope: q.scope, type: q.type, elementId: el, text: q.text,
            points: q.points, alt: !!q.alt, guidance: q.guidance, prompt: q.prompt,
            allShipTypes: q.ship === 'all', shipTypes: q.ship === 'all' ? [] : q.ship, added: !!q.added,
          };
        }),
      })).count);

      // Checklists: written as Draft, then published, which locks them.
      const ix = makeIndex({ questions: bank.questions, elements: bank.elements, sections });
      for (const cl of CHECKLISTS.filter((x) => x.scheme === scheme)) {
        const items = bank.questions.filter((q) => !cl.pick.scope || q.scope === cl.pick.scope);
        const id = randomUUID();
        await tx.checklist.create({ data: { id, scheme, key: cl.key, name: cl.name, version: cl.version, engines: cl.engines, source: cl.source(data.source) } });
        add('checklistItems', (await tx.checklistItem.createMany({
          data: items.map((q, i) => ({
            checklistId: id, questionId: questionId.get(q.id)!, position: i + 1, code: q.code, scope: q.scope, type: q.type,
            sectionCode: q.section, elementCode: q.element, text: q.text, points: q.points, alt: !!q.alt,
            allShipTypes: q.ship === 'all', shipTypes: q.ship === 'all' ? [] : q.ship,
          })),
        })).count);
        const limits = limitsFor(ix, items.map((q) => q.id));
        add('checklistLimits', (await tx.checklistLimit.createMany({
          data: Object.entries(limits).map(([k, l]) => ({ checklistId: id, elementId: elementId.get(k)!, maxPoints: l.max, minPoints: l.min })),
        })).count);
        await tx.checklist.update({ where: { id }, data: { status: 'Published', publishedAt: new Date(cl.published) } });
        add('checklists', 1);

        // Matrix cells for this checklist
        add('assignments', (await tx.assignment.createMany({
          data: cl.shipTypes.flatMap((t) => cl.auditTypes.map((a) => ({ scheme, shipTypeId: shipTypeId.get(t)!, auditTypeId: auditTypeId.get(a)!, checklistId: id }))),
        })).count);
      }

      // Sample register
      if (sample) {
        const companies = [...new Set(SAMPLE_VESSELS[scheme].map((v) => v.company))];
        const companyId = new Map(companies.map((n) => [n, randomUUID()]));
        add('companies', (await tx.company.createMany({ data: companies.map((name) => ({ id: companyId.get(name)!, scheme, name })) })).count);
        const vesselId = new Map(SAMPLE_VESSELS[scheme].map((v) => [v.name, randomUUID()]));
        add('vessels', (await tx.vessel.createMany({
          data: SAMPLE_VESSELS[scheme].map((v) => ({ id: vesselId.get(v.name)!, scheme, name: v.name, ref: v.ref, flag: v.flag, shipTypeId: shipTypeId.get(v.type)!, companyId: companyId.get(v.company)! })),
        })).count);

        // Sample client: contacts, certificates, applications and invoices for one company
        const client: ClientSeed = SAMPLE_CLIENTS[scheme];
        const cid = companyId.get(client.company);
        if (!cid) throw new Error(`Sample client ${client.company} has no vessels in SAMPLE_VESSELS.`);
        const vid = (name: string) => {
          const id = vesselId.get(name);
          if (!id) throw new Error(`Sample client vessel ${name} is not in SAMPLE_VESSELS.`);
          return id;
        };
        await tx.company.update({ where: { id: cid }, data: client.details });
        add('clientContacts', (await tx.clientContact.createMany({ data: client.contacts.map((c) => ({ scheme, companyId: cid, ...c, main: !!c.main })) })).count);

        // The other sample companies: details and a main contact; ships: their own contacts.
        let others = 0;
        for (const [name, id] of companyId) {
          const d = SAMPLE_COMPANY_DETAILS[name];
          if (!d || id === cid) continue;
          const { contact, ...details } = d;
          await tx.company.update({ where: { id }, data: details });
          await tx.clientContact.create({ data: { scheme, companyId: id, ...contact, main: true } });
          others += 1;
        }
        add('clientContacts', others);
        const vesselContacts = SAMPLE_VESSELS[scheme].flatMap((v) => (SAMPLE_VESSEL_CONTACTS[v.name] ?? []).map((c) => ({ scheme, vesselId: vesselId.get(v.name)!, ...c, main: !!c.main })));
        add('vesselContacts', (await tx.vesselContact.createMany({ data: vesselContacts })).count);
        const applicationId = new Map(client.applications.map((a) => [a.ref, randomUUID()]));
        for (const a of client.applications) {
          const form = [{ title: 'The ship', rows: [['Name', a.vessel], ['Contact person', a.contact]] }];
          await tx.application.create({
            data: {
              id: applicationId.get(a.ref)!, scheme, ref: a.ref, companyId: cid, vesselId: vid(a.vessel), programme: a.programme, status: a.status, stage: a.stage,
              officeNeeded: a.officeNeeded, answers: { vessel: a.vessel, contact: a.contact }, form, contactName: a.contact, submittedAt: fromToday(a.submitted), note: a.note,
              steps: { create: a.steps.map((st) => ({ step: st.step, doneOn: fromToday(st.day), note: st.note })) },
            },
          });
          add('applications', 1);
        }
        add('certificates', (await tx.certificate.createMany({
          data: client.certificates.map((c) => ({
            scheme, number: c.number, scope: c.scope, companyId: cid, level: c.scope === 'office' ? 'Office certificate' : scheme === 'sea' ? 'Green Award' : 'Gold', vesselId: c.vessel ? vid(c.vessel) : null,
            issuedOn: fromToday(c.issued), expiresOn: fromToday(c.expires), nextSurveyOn: c.nextSurvey === undefined ? null : fromToday(c.nextSurvey),
          })),
        })).count);
        add('invoices', (await tx.invoice.createMany({
          data: client.invoices.map((i) => ({
            scheme, number: i.number, companyId: cid, vesselId: i.vessel ? vid(i.vessel) : null, applicationId: i.application ? applicationId.get(i.application) : null,
            issuedOn: fromToday(i.issued), dueOn: fromToday(i.due), description: i.description, amount: i.amount, net: i.amount,
            status: i.paid === undefined ? 'Open' as const : 'Paid' as const, paidOn: i.paid === undefined ? null : fromToday(i.paid),
          })),
        })).count);
      }
    }

    await tx.auditLog.create({ data: { action: 'seed', entity: 'database', after: c } });
    return c;
  }, { timeout: 120_000, maxWait: 30_000 });

  return { seeded: true, counts };
}
