'use client';

/**
 * The register's companies and ship contacts when the console is not connected to the API (role preview, local review).
 * The real companies from the database once the preview loaded them (public-register.ts), else built-in sample
 * organisations and contacts; edits are kept in this browser. With the API on, none of this is used.
 * Not real organisations.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Vessel } from '@gaf/checklist-schema';
import type { Company, CompanyInput, ContactInfo, ContactInput, RegisterVessel } from './api-data';
import { addContact, changeContact, removeContact } from './contacts';
import { SCHEMES, isSchemeKey } from './schemes';
import { readJson, writeStorage } from './storage';
import { useRealRegister } from './public-register';

type Details = Omit<Company, 'id' | 'name' | 'vessels' | 'contacts'>;
const d = (country: string, address: string, vat: string, registration: string, phone: string, email: string, invoiceEmail: string, extra: Partial<Details> = {}): Details => ({
  country, address, postalAddress: null, invoiceAddress: null, vat, registration, imoNumber: null, website: null, phone, email, invoiceEmail, ...extra,
});
const c = (id: string, name: string, role: string, email: string, phone: string, main = false): ContactInfo => ({ id, name, role, email, phone, main });

/** Company details by name. */
const SAMPLE_COMPANIES: Record<string, { details: Details; contacts: ContactInfo[] }> = {
  'Halvorsen Tankers AS': { details: d('Norway', 'Strandkaien 12\n4005 Stavanger', 'NO 912 345 678 MVA', '912345678', '+47 51 55 01 20', 'fleet@halvorsen-tankers.example', 'invoices@halvorsen-tankers.example', { imoNumber: '5120431', website: 'www.halvorsen-tankers.example' }), contacts: [c('hc1', 'Ingrid Solberg', 'Fleet manager', 'ingrid.solberg@halvorsen-tankers.example', '+47 51 55 01 21', true)] },
  'Kyma Tanker Management': { details: d('Greece', 'Akti Kondyli 20\n185 45 Piraeus', 'EL099765432', '765432101000', '+30 210 555 0220', 'ops@kyma-tankers.example', 'accounts@kyma-tankers.example', { imoNumber: '5340917' }), contacts: [c('kc1', 'Nikos Papadakis', 'Technical director', 'n.papadakis@kyma-tankers.example', '+30 210 555 0221', true)] },
  'Adriatica Chemical Shipping': { details: d('Malta', 'Triq il-Port 8\nValletta VLT 1021', 'MT 1234-5678', 'C 54321', '+356 2123 4400', 'fleet@adriatica-chem.example', 'invoices@adriatica-chem.example', { imoNumber: '5411208' }), contacts: [c('ac1', 'Maria Camilleri', 'DPA', 'dpa@adriatica-chem.example', '+356 2123 4401', true)] },
  'Bluewater Bulk Management': { details: d('Cyprus', 'Leoforos Archiepiskopou 3\n3036 Limassol', 'CY10234567X', 'HE 234567', '+357 25 555 310', 'fleet@bluewater-bulk.example', 'accounts@bluewater-bulk.example', { imoNumber: '5502716', website: 'www.bluewater-bulk.example' }), contacts: [c('bc1', 'Andreas Georgiou', 'Fleet superintendent', 'a.georgiou@bluewater-bulk.example', '+357 25 555 311', true)] },
  'Meridian Gas Carriers': { details: d('Greece', 'Akti Miaouli 47\n185 36 Piraeus', 'EL099123456', '123456701000', '+30 210 555 0140', 'fleet@meridian-gas.example', 'invoices@meridian-gas.example', { imoNumber: '5873421', website: 'www.meridian-gas.example' }), contacts: [c('mc1', 'Sanne Visser', 'Fleet manager', 'fleet@meridian-gas.example', '+30 210 555 0140', true), c('mc2', 'Ahmed Haddad', 'Designated Person Ashore', 'dpa@meridian-gas.example', '+30 210 555 0141'), c('mc3', 'Ruth Jansen', 'Accounts payable', 'invoices@meridian-gas.example', '+30 210 555 0150')] },
  'Westerly Container Lines': { details: d('Singapore', '10 Anson Road #20-01\nSingapore 079903', 'M2-0123456-7', '201234567K', '+65 6555 0140', 'fleet@westerly-lines.example', 'ap@westerly-lines.example', { imoNumber: '5610093', website: 'www.westerly-lines.example' }), contacts: [c('wc1', 'Wei Ling Tan', 'Vessel manager', 'weiling.tan@westerly-lines.example', '+65 6555 0141', true)] },
  'Northbank Offshore': { details: d('Netherlands', 'Wilhelminakade 91\n3072 AP Rotterdam', 'NL8123.45.678.B01', '24123456', '+31 10 555 0170', 'fleet@northbank-offshore.example', 'invoices@northbank-offshore.example', { imoNumber: '5703318' }), contacts: [c('nc1', 'Pieter de Boer', 'Marine manager', 'p.deboer@northbank-offshore.example', '+31 10 555 0171', true)] },
  'Hanse Ro-Ro Lines': { details: d('Germany', 'Am Strande 5\n18055 Rostock', 'DE 123 456 789', 'HRB 12345', '+49 381 555 0160', 'flotte@hanse-roro.example', 'rechnung@hanse-roro.example', { imoNumber: '5804420', website: 'www.hanse-roro.example' }), contacts: [c('hr1', 'Katrin Vogel', 'Fleet manager', 'k.vogel@hanse-roro.example', '+49 381 555 0161', true)] },
  'Van Dijk Binnenvaart': { details: d('Netherlands', 'Maashaven Zuidzijde 2\n3081 AA Rotterdam', 'NL8456.78.901.B01', '24456789', '+31 10 555 0180', 'info@vandijk-binnenvaart.example', 'facturen@vandijk-binnenvaart.example', { website: 'www.vandijk-binnenvaart.example' }), contacts: [c('vd1', 'Joost van Dijk', 'Owner', 'joost@vandijk-binnenvaart.example', '+31 10 555 0181', true)] },
  'Rheinland Tankschiff GmbH': { details: d('Germany', 'Hafenstraße 14\n47119 Duisburg', 'DE 234 567 890', 'HRB 23456', '+49 203 555 0130', 'info@rheinland-tank.example', 'buchhaltung@rheinland-tank.example'), contacts: [c('rt1', 'Jens Brandt', 'Disponent', 'j.brandt@rheinland-tank.example', '+49 203 555 0131', true)] },
  'Delta Container Barging': { details: d('Netherlands', 'Waalhaven Z.z. 20\n3089 JH Rotterdam', 'NL8234.56.789.B01', '24234567', '+31 10 555 0190', 'planning@delta-barging.example', 'facturen@delta-barging.example', { website: 'www.delta-barging.example' }), contacts: [c('dc1', 'Mark Hofman', 'Planner', 'm.hofman@delta-barging.example', '+31 10 555 0191', true)] },
  'Donau Schub GmbH': { details: d('Austria', 'Handelskai 94\n1200 Wien', 'ATU12345678', 'FN 123456a', '+43 1 555 0120', 'office@donau-schub.example', 'rechnung@donau-schub.example'), contacts: [c('ds1', 'Lukas Gruber', 'Geschäftsführer', 'l.gruber@donau-schub.example', '+43 1 555 0121', true)] },
  'Riverline Cruises': { details: d('Switzerland', 'Rheinstrasse 25\n4052 Basel', 'CHE-123.456.789 MWST', 'CH-270.3.012.345-6', '+41 61 555 0140', 'fleet@riverline.example', 'finance@riverline.example', { website: 'www.riverline.example' }), contacts: [c('rl1', 'Anja Keller', 'Fleet operations', 'a.keller@riverline.example', '+41 61 555 0141', true)] },
  'Maas Zand en Grind': { details: d('Netherlands', 'Havenweg 3\n6001 Weert', 'NL8345.67.890.B01', '24345678', '+31 495 555 010', 'info@maaszand.example', 'administratie@maaszand.example'), contacts: [c('mz1', 'Sjef Verhoeven', 'Owner', 'sjef@maaszand.example', '+31 495 555 011', true)] },
  'Rheinhafen Terminal Köln': { details: d('Germany', 'Hafenstraße 1\n50678 Köln', 'DE 345 678 901', 'HRB 34567', '+49 221 555 0100', 'terminal@rheinhafen-koeln.example', 'buchhaltung@rheinhafen-koeln.example'), contacts: [c('rk1', 'Sabine Lehmann', 'Terminalleiterin', 's.lehmann@rheinhafen-koeln.example', '+49 221 555 0101', true)] },
};

/** Sample contacts for some ships, by ship number. Ships not listed fall back to their company's main contact. */
const SAMPLE_SHIP_CONTACTS: Record<string, ContactInfo[]> = {
  '9734512': [c('s1', 'Captain Erik Dahl', 'Master', 'master.nordicaurora@halvorsen-tankers.example', '+47 51 55 02 01', true), c('s2', 'Silje Moe', 'Technical superintendent', 's.moe@halvorsen-tankers.example', '+47 51 55 01 25')],
  '9802233': [c('s3', 'Tor Haugland', 'Technical superintendent', 't.haugland@halvorsen-tankers.example', '+47 51 55 01 26', true)],
  '9691470': [c('s4', 'Captain Yannis Stavrou', 'Master', 'master.aegeandawn@kyma-tankers.example', '+30 210 555 0230', true)],
  '9812045': [c('s5', 'Captain Dimitris Kostas', 'Master', 'master.pacificlumen@meridian-gas.example', '+30 210 555 0160', true), c('s6', 'Eleni Marinou', 'Superintendent', 'e.marinou@meridian-gas.example', '+30 210 555 0142')],
  '9745566': [c('s7', 'Joana Ferreira', 'Superintendent', 'j.ferreira@meridian-gas.example', '+351 21 555 0100', true)],
  '9703388': [c('s8', 'Rahul Menon', 'Technical superintendent', 'r.menon@westerly-lines.example', '+65 6555 0145', true)],
  '02334567': [c('s9', 'Joost van Dijk', 'Schipper', 'rijnvaart7@vandijk-binnenvaart.example', '+31 6 5555 0107', true)],
  '04801234': [c('s10', 'Thomas Weber', 'Schiffsführer', 'mosella@rheinland-tank.example', '+49 171 555 0104', true)],
  '02339011': [c('s11', 'Kapitän Reto Frei', 'Captain', 'amadora@riverline.example', '+41 79 555 0109', true)],
};

interface Store {
  /** Company id → changed fields. */
  edits: Record<string, CompanyInput>;
  /** Companies added in this browser. */
  added: Company[];
  /** Ship id → its contacts, once someone changed them. */
  ships: Record<string, ContactInfo[]>;
  /** Company id → its contacts, once someone changed them. */
  people: Record<string, ContactInfo[]>;
}
const KEY = 'gaf-register-v1';
const CHANGED = 'gaf-register-changed';
const EMPTY: Store = { edits: {}, added: [], ships: {}, people: {} };
const read = (): Store => ({ ...EMPTY, ...(readJson<Partial<Store>>(KEY) ?? {}) });
const NONE: Details = { country: null, address: null, postalAddress: null, invoiceAddress: null, invoiceEmail: null, vat: null, registration: null, imoNumber: null, website: null, phone: null, email: null, moreEmails: [], moreInvoiceEmails: [], shipTypes: [] };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
let seq = 0;
const newId = (p: string) => `${p}-${Date.now().toString(36)}${(seq += 1)}`;

/** One workspace's companies and ship contacts for the preview. `vessels` is the workspace's register. */
export function useLocalRegister(scheme: string, vessels: Pick<RegisterVessel, 'id' | 'ref' | 'company' | 'companyId'>[]) {
  const [store, setStore] = useState<Store>(EMPTY);
  /** Role preview with the real register: the database's companies instead of the sample ones. */
  const real = useRealRegister(scheme);
  useEffect(() => {
    const load = () => setStore(read());
    load();
    window.addEventListener(CHANGED, load);
    return () => window.removeEventListener(CHANGED, load);
  }, []);
  const save = useCallback((fn: (s: Store) => Store) => {
    const next = fn(read());
    writeStorage(KEY, JSON.stringify(next));
    setStore(next);
    window.dispatchEvent(new Event(CHANGED));
  }, []);

  /** A ship moved in this browser says which company it belongs to; the sample ships only carry its name. */
  const companyIdOf = useCallback((v: Pick<RegisterVessel, 'company' | 'companyId'>) => v.companyId ?? `local-${scheme}-${slug(v.company)}`, [scheme]);

  const companies = useMemo<Company[]>(() => {
    if (real) {
      const count = (id: string) => vessels.filter((v) => (v as RegisterVessel).active !== false && companyIdOf(v) === id).length;
      const added = store.added.filter((a) => a.id.startsWith(`local-${scheme}-`)).map((a) => ({ ...a, ...store.edits[a.id], aka: '', contacts: store.people[a.id] ?? [], vessels: count(a.id) }));
      /* A ship accepted from an application of a company that is new to Green Award brings its company along. */
      const known = new Set([...real.companies.map((c) => c.name), ...added.map((c) => c.name)]);
      const brought = [...new Set(vessels.filter((v) => !(v as RegisterVessel).companyId && !known.has(v.company) && (v as RegisterVessel).active !== false).map((v) => v.company))].map((name): Company => {
        const id = `local-${scheme}-${slug(name)}`;
        return { ...NONE, ...store.edits[id], id, name: store.edits[id]?.name ?? name, aka: name, state: store.edits[id]?.state ?? 'active', contacts: store.people[id] ?? [], vessels: count(id) };
      });
      return [...real.companies.map((c) => ({ ...c, ...store.edits[c.id], aka: c.name, contacts: store.people[c.id] ?? c.contacts ?? [], vessels: count(c.id) })), ...added, ...brought]
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    const samples = isSchemeKey(scheme) ? SCHEMES[scheme].vessels : [];
    /* Ships that name their company only, or by an id made from its name in this browser, bring the company along. */
    const named = (v: Pick<RegisterVessel, 'companyId'>) => !v.companyId || (v.companyId.startsWith(`local-${scheme}-`) && !store.added.some((a) => a.id === v.companyId));
    const names = [...new Set([...samples, ...vessels.filter(named)].map((v) => v.company))];
    const count = (id: string) => vessels.filter((v) => companyIdOf(v) === id).length;
    const base = names.map((name): Company => {
      const id = `local-${scheme}-${slug(name)}`;
      const s = SAMPLE_COMPANIES[name];
      return {
        ...NONE, ...s?.details, ...store.edits[id], id, name: store.edits[id]?.name ?? name, aka: name, state: store.edits[id]?.state ?? 'active', contacts: store.people[id] ?? s?.contacts ?? [], vessels: count(id),
      };
    });
    const added = store.added.filter((a) => a.id.startsWith(`local-${scheme}-`)).map((a) => ({
      // The sample certificates know companies by name only: a second company with the same name has none of them.
      ...a, ...store.edits[a.id], aka: names.includes(a.name) || store.added.some((x) => x !== a && x.name === a.name) ? '' : a.name,
      contacts: store.people[a.id] ?? [], vessels: count(a.id) }));
    return [...base, ...added].sort((a, b) => a.name.localeCompare(b.name));
  }, [scheme, vessels, store, companyIdOf, real]);
  const people = (s: Store, id: string) => s.people[id] ?? companies.find((x) => x.id === id)?.contacts ?? [];

  const shipContacts = useCallback((v: Pick<Vessel, 'id' | 'ref'>): ContactInfo[] => store.ships[v.id] ?? (v as RegisterVessel).contacts ?? SAMPLE_SHIP_CONTACTS[v.ref] ?? [], [store.ships]);

  return {
    companies,
    companyIdOf,
    shipContacts,
    addCompanyContact: (id: string, input: ContactInput) => save((s) => ({ ...s, people: { ...s.people, [id]: addContact(people(s, id), newId('cc'), input) } })),
    updateCompanyContact: (id: string, contactId: string, input: Partial<ContactInput>) => save((s) => ({ ...s, people: { ...s.people, [id]: changeContact(people(s, id), contactId, input) } })),
    removeCompanyContact: (id: string, contactId: string) => save((s) => ({ ...s, people: { ...s.people, [id]: removeContact(people(s, id), contactId) } })),
    saveCompany: (id: string | null, input: CompanyInput & { name: string }): Company => {
      if (id) { save((s) => ({ ...s, edits: { ...s.edits, [id]: { ...s.edits[id], ...input } } })); return companies.find((x) => x.id === id)!; }
      const created: Company = { ...NONE, state: 'active', ...input, id: `local-${scheme}-${newId('new')}`, vessels: 0, contacts: [] };
      save((s) => ({ ...s, added: [...s.added, created] }));
      return created;
    },
    addShipContact: (v: Pick<Vessel, 'id' | 'ref'>, input: ContactInput) => save((s) => {
      return { ...s, ships: { ...s.ships, [v.id]: addContact(s.ships[v.id] ?? (v as RegisterVessel).contacts ?? SAMPLE_SHIP_CONTACTS[v.ref] ?? [], newId('vc'), input) } };
    }),
    updateShipContact: (v: Pick<Vessel, 'id' | 'ref'>, id: string, input: Partial<ContactInput>) => save((s) => {
      return { ...s, ships: { ...s.ships, [v.id]: changeContact(s.ships[v.id] ?? (v as RegisterVessel).contacts ?? SAMPLE_SHIP_CONTACTS[v.ref] ?? [], id, input) } };
    }),
    removeShipContact: (v: Pick<Vessel, 'id' | 'ref'>, id: string) => save((s) => {
      return { ...s, ships: { ...s.ships, [v.id]: removeContact(s.ships[v.id] ?? (v as RegisterVessel).contacts ?? SAMPLE_SHIP_CONTACTS[v.ref] ?? [], id) } };
    }),
  };
}
