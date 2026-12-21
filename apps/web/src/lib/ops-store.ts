'use client';

/**
 * Work that staff record around audits: availability, proposed dates, report progress, notes,
 * audits kept offline and invoice progress. Kept in this browser until the API exists.
 */
import { useCallback, useEffect, useState } from 'react';
import type { PlatinumLabel, SchemeKey } from '@gaf/checklist-schema';
import type { Tariff } from './operations';
import { readJson, writeStorage } from './storage';

export interface Leave { id: string; person: string; from: string; to: string; reason: string }
export interface Proposal { id: string; vesselId: string; date: string; by: string; note?: string; planned?: boolean }
/** Dates each document was done: agenda sent, survey note handed over, report sent to client, letter sent. */
export interface ReportState { agenda?: string; note?: string; report?: string; letter?: string; notes?: string }
export const GHG_STEPS = ['To assess', 'Eligible, in progress', 'Label given', 'Not eligible'] as const;
export type GhgStep = (typeof GHG_STEPS)[number];
export interface GhgFollow { step: GhgStep; note?: string; on: string; by: string }
/** A port, charterer or other party that gives Green Award ships an incentive, and the text of that incentive. */
export interface IncentiveProvider {
  id: string; name: string; kind: 'Port' | 'Charterer' | 'Terminal' | 'Bank or insurer' | 'Other'; country?: string;
  schemes: ('sea' | 'inland')[];
  /** What a certified ship gets, as it may be shown on the website. */
  incentive: string;
  /** Which levels it applies to, e.g. "Gold and Platinum" (Inland) or "all certified ships". */
  levels?: string; website?: string; contact?: string; email?: string;
  /** Sent the monthly amendment list. */
  amendments: boolean;
  onWebsite: boolean; active: boolean; validUntil?: string; note?: string; updatedOn: string; updatedBy: string;
}

export interface FindingNote {
  observation?: string; evidence?: string; rootCause?: string; action?: string; deadline?: string; comment?: string;
  /** When and by whom the finding was accepted with these notes. */
  acceptedOn?: string; acceptedBy?: string;
  updatedOn?: string; updatedBy?: string;
}
export type InvoiceStatus = 'To raise' | 'Raised' | 'Exported to finance' | 'Paid';

export interface OpsState {
  leave: Leave[];
  proposals: Proposal[];
  reports: Record<string, ReportState>;
  /** Audits kept on this device for offline work. */
  offline: Record<string, boolean>;
  invoices: Record<string, InvoiceStatus>;
  /** Sample data: the net amount an invoice was raised for, so a later tariff change leaves it alone. */
  invoiceNets: Record<string, number>;
  /** Sample data: tariffs changed in the console, per workspace. */
  tariffs: Partial<Record<SchemeKey, Tariff[]>>;
  /** Invoice id → date of the last payment reminder to the client. */
  invoiceReminders: Record<string, string>;
  /** Month (YYYY-MM) → date the amendment list was sent to incentive providers. */
  amendments: Record<string, string>;
  /** Certificate id → when this version was reviewed and sent to the provider. */
  certDispatch: Record<string, { version: number; reviewed: string; sent?: string }>;
  /** Inland: vessel id → the certificate level recorded for it (the information a certificate still needs). */
  levels: Record<string, string>;
  /** Inland: vessel id → the Platinum labels recorded with that level. */
  platinum: Record<string, PlatinumLabel[]>;
  /** Seagoing: certificate id → its GHG label, empty for none. */
  ghg: Record<string, string>;
  /** Seagoing: certificate id → the GHG label follow-up after certification (Research). */
  ghgFollow: Record<string, GhgFollow>;
  /** Finding key (audit id | question or element) → the surveyor's notes on the finding, as in the findings database. */
  findingNotes: Record<string, FindingNote>;
  incentiveProviders: IncentiveProvider[];
  /** Certificate id → extra events added in the console. */
  certEvents: Record<string, { date: string; kind: 'Extension' | 'Date change' | 'Revoked' | 'Issued' | 'Level change'; note: string;
    /** Level change: the new level and Platinum labels. */
    level?: string; platinum?: PlatinumLabel[];
    /** Extensions (`date` is the new expiry date): when it was recorded, the expiry date before it, and when management decided. */
    on?: string; from?: string; decidedOn?: string }[]>;
  /** Sample data: extension id → what Finance did with it. */
  extensionBilling: Record<string, { status: 'Invoiced' | 'No charge'; on: string; note?: string; net?: number; invoice?: string }>;
}

const EMPTY: OpsState = { leave: [], proposals: [], reports: {}, offline: {}, invoices: {}, invoiceNets: {}, tariffs: {}, amendments: {}, certEvents: {}, extensionBilling: {}, certDispatch: {}, invoiceReminders: {}, levels: {}, platinum: {}, ghg: {}, ghgFollow: {}, findingNotes: {}, incentiveProviders: [] };
const KEY = 'gaf-ops-v1';
const CHANGED = 'gaf-ops-changed';

export const readOps = (): OpsState => ({ ...EMPTY, ...(readJson<Partial<OpsState>>(KEY) ?? {}) });

export function useOps() {
  const [ops, setOps] = useState<OpsState>(EMPTY);
  useEffect(() => {
    const refresh = () => setOps(readOps());
    refresh();
    window.addEventListener(CHANGED, refresh);
    window.addEventListener('storage', refresh);
    return () => { window.removeEventListener(CHANGED, refresh); window.removeEventListener('storage', refresh); };
  }, []);
  const save = useCallback((fn: (s: OpsState) => OpsState) => {
    writeStorage(KEY, JSON.stringify(fn(readOps())));
    window.dispatchEvent(new Event(CHANGED));
  }, []);
  return { ops, save };
}

export const newId = () => Math.random().toString(36).slice(2, 9);
