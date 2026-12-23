'use client';

/**
 * The real register in the role preview: ships, companies (with addresses and contacts) and certificates read from the Green Award database on AWS,
 * through the API's open route GET /v1/public/:scheme/register (no sign-in). Off by default since 2026-12-23:
 * the preview shows samples unless it is built with NEXT_PUBLIC_PREVIEW_DATA=live. Audits, applications and the other screens keep their samples.
 */
import { createContext, useContext } from 'react';
import { splitLevel, type SchemeKey } from '@gaf/checklist-schema';
import type { Company, ContactInfo, RegisterVessel } from './api-data';
import type { Certificate } from './operations';
import { SCHEMES, type ShipType } from './schemes';

/** What the API sends (apps/api/src/modules/register/public-register.ts). Details and contacts are missing from an API from before them. */
interface PublicRegister {
  companies: ({ id: string; name: string; country: string | null; ships: number; contacts?: ContactInfo[] } & Partial<Pick<Company,
    'address' | 'postalAddress' | 'invoiceAddress' | 'invoiceEmail' | 'moreInvoiceEmails' | 'email' | 'moreEmails' | 'phone' | 'website' | 'vat' | 'registration' | 'imoNumber'>>)[];
  ships: { id: string; name: string; ref: string; type: string; flag: string | null; built: number | null; homePort: string | null; companyId: string; company: string; owner?: string | null; invoiceEmails?: string[]; contacts?: ContactInfo[] }[];
  certificates: { number: string; kind: 'Ship' | 'Office'; ship: string | null; company: string; level: string | null; issued: string; expires: string }[];
}

/** One workspace's real register, in the shapes the console uses. */
export interface RealRegister { vessels: RegisterVessel[]; companies: Company[]; certs: Certificate[]; shipTypes: ShipType[] }
export type RealRegisters = Partial<Record<SchemeKey, RealRegister>>;

const BASE = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
/**
 * Off unless the site is built with NEXT_PUBLIC_PREVIEW_DATA=live (and the API address): the preview shows its samples and
 * asks the database for nothing. The real sign-in does not depend on this.
 */
export const realRegisterAvailable = Boolean(BASE) && process.env.NEXT_PUBLIC_PREVIEW_DATA === 'live';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const norm = (s: string) => s.trim().toLowerCase();

/** The database names ship types; the console works with ids. Known names keep the built-in id, others get one. */
function typesFor(scheme: SchemeKey, names: string[]): { list: ShipType[]; idOf: (name: string) => string } {
  const list = [...SCHEMES[scheme].shipTypes];
  const byName = new Map(list.map((t) => [norm(t.name), t.id]));
  for (const name of names) {
    if (byName.has(norm(name))) continue;
    const id = slug(name) || 'other';
    byName.set(norm(name), id);
    list.push({ id, name });
  }
  return { list, idOf: (name) => byName.get(norm(name)) ?? 'other' };
}

export function toRealRegister(scheme: SchemeKey, r: PublicRegister): RealRegister {
  const types = typesFor(scheme, [...new Set(r.ships.map((s) => s.type))]);
  const vessels: RegisterVessel[] = r.ships.map((s) => ({
    id: s.id, name: s.name, ref: s.ref, type: types.idOf(s.type), company: s.company, companyId: s.companyId,
    flag: s.flag ?? '', built: s.built, homePort: s.homePort, active: true,
    owner: s.owner ?? undefined, invoiceEmails: s.invoiceEmails ?? [], contacts: s.contacts ?? [],
  }));
  const companyOf = new Map(r.companies.map((c) => [c.id, c]));
  const companies: Company[] = r.companies.map((c) => ({
    id: c.id, name: c.name, country: c.country, state: 'active', vessels: c.ships,
    // Company contacts cover all its ships unless staff limit them (that is not sent here).
    contacts: (c.contacts ?? []).map((p) => ({ ...p, allVessels: true, vesselIds: [] })),
    address: c.address ?? null, postalAddress: c.postalAddress ?? null, invoiceAddress: c.invoiceAddress ?? null, invoiceEmail: c.invoiceEmail ?? null,
    vat: c.vat ?? null, registration: c.registration ?? null, imoNumber: c.imoNumber ?? null, website: c.website ?? null, phone: c.phone ?? null, email: c.email ?? null,
    moreEmails: c.moreEmails ?? [], moreInvoiceEmails: c.moreInvoiceEmails ?? [],
    shipTypes: [...new Set(vessels.filter((v) => v.companyId === c.id).map((v) => v.type))],
  }));
  // Certificates name their ship and company; the ship is found by both, so two ships of the same name stay apart.
  const shipKey = (ship: string, company: string) => `${norm(ship)}|${norm(company)}`;
  const shipBy = new Map(vessels.map((v) => [shipKey(v.name, v.company), v]));
  const certs: Certificate[] = r.certificates.map((c) => {
    const v = c.ship ? shipBy.get(shipKey(c.ship, c.company)) : undefined;
    const company = v ? companyOf.get(v.companyId ?? '') : r.companies.find((x) => x.name === c.company);
    return {
      id: c.number, no: c.number, kind: c.kind, company: c.company, companyId: company?.id,
      ...(v ? { vesselId: v.id } : {}), ...splitLevel(c.level ?? ''),
      issued: c.issued, expires: c.expires, version: 1,
    };
  });
  return { vessels, companies, certs, shipTypes: types.list };
}

export async function loadRealRegister(scheme: SchemeKey): Promise<RealRegister> {
  const res = await fetch(`${BASE}/v1/public/${scheme}/register`);
  if (!res.ok) throw new Error(`The register could not be loaded (HTTP ${res.status}).`);
  return toRealRegister(scheme, (await res.json()) as PublicRegister);
}

/** The real registers of the role preview, once loaded. Empty when signed in (the API mode has its own) or without the API. */
export const RealRegisterContext = createContext<RealRegisters>({});
export const useRealRegister = (scheme: string): RealRegister | undefined => useContext(RealRegisterContext)[scheme as SchemeKey];
