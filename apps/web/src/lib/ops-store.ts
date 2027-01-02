'use client';

/**
 * Work that staff record around audits: availability, proposed dates, report progress, notes,
 * audits kept offline and invoice progress. Kept in this browser until the API exists.
 */
import { useCallback, useEffect, useState } from 'react';
import type { GhgRecord, PlatinumLabel, SchemeKey } from '@gaf/checklist-schema';
import type { Tariff } from './operations';
import { readJson, writeStorage } from './storage';
import type { Signatory } from './signatory';

export interface Leave { id: string; person: string; from: string; to: string; reason: string }
export interface Proposal { id: string; vesselId: string; date: string; by: string; note?: string; planned?: boolean }
/** Dates each document was done: agenda sent, survey note handed over, report sent to client, letter sent. */
export interface ReportState { agenda?: string; note?: string; report?: string; letter?: string; notes?: string }
/** The GHG follow-up from before the yearly records. Only read, so that an earlier note can be kept with the ship. */
export interface GhgFollow { step: string; note?: string; on: string; by: string }
/** A port, charterer or other party that gives Green Award ships an incentive, and the text of that incentive. */
export interface IncentiveProvider {
  id: string; name: string; kind: 'Port' | 'Charterer' | 'Terminal' | 'Bank or insurer' | 'Other'; country?: string;
  schemes: ('sea' | 'inland')[];
  /** What a certified ship gets, as it may be shown on the website. */
  incentive: string;
  /** Which levels it applies to, e.g. "Gold and Platinum" (Inland) or "all certified ships". */
  levels?: string; website?: string; contact?: string; email?: string;
  /** Postal address, one line per line. */
  address?: string;
  /** Sent the monthly amendment list. */
  amendments: boolean;
  onWebsite: boolean; active: boolean; validUntil?: string; note?: string; updatedOn: string; updatedBy: string;
}

/** Who an invoice for this ship goes to, when that is not the company's invoice details. Empty fields fall back to the company. */
export interface ShipBilling {
  /** Company name on the invoice, when it is a different company (e.g. the owner or charterer pays). */
  name?: string; address?: string; vat?: string; emails?: string[];
  /** Gross tonnage (Seagoing), used by tariff rules. */
  gt?: number;
  updatedOn: string; updatedBy: string;
}
export interface InvoiceLine { id: string; text: string; amount: number; by?: string; on?: string; travel?: boolean }
/** What the system adds to an invoice before and after it is raised. */
export interface InvoiceExtra {
  po?: string;
  /** Lines besides the fee: travel costs, other tariffs. Euros without VAT. */
  lines?: InvoiceLine[];
  /** Draft (concept): made by, and sent to the client (e.g. to get a purchase order number). */
  draftOn?: string; draftBy?: string; draftSentOn?: string;
  /** Approved and raised by Finance: someone other than who made the draft. */
  approvedOn?: string; approvedBy?: string;
  sentOn?: string; sentBy?: string; sentTo?: string[];
}
export interface CreditNote {
  id: string; no: string; invoiceId: string; invoiceNo: string; company: string; vesselId?: string;
  reason: string; net: number; vat: number; date: string; by: string;
  status: 'Raised'; sentOn?: string;
}
/** Travel costs a surveyor or inspector entered for an audit: they go on its invoice. */
export interface TravelCost {
  /** The total of the items; it goes on the invoice. */
  amount: number; note?: string; by: string; on: string;
  items?: ExpenseItem[];
}
/** One expense of the surveyor, with a photo of its receipt (a small JPEG, kept in this browser). */
export interface ExpenseItem { id: string; date: string; what: string; amount: number; receipt?: string }
/** A tariff that Finance added, with the rule that says when an invoice uses it. */
export interface TariffRule {
  key: string; name: string; amount: number; note?: string;
  /** What it is the fee for; 'extra' lines are only added to an invoice by hand. */
  applies: 'survey' | 'office' | 'application' | 'shipwaste' | 'extra';
  shipTypes?: string[]; gtFrom?: number; gtTo?: number;
}

export interface ReminderRules { certOn: boolean; certDays: number[]; findingOn: boolean; findingDays: number; overdueOn: boolean }
export const DEFAULT_REMINDERS: ReminderRules = { certOn: true, certDays: [180, 90, 30], findingOn: true, findingDays: 14, overdueOn: true };

export interface DueComment { id: string; text: string; by: string; on: string }
export interface ClientConfirm { askedOn?: string; askedBy?: string; confirmedOn?: string; confirmedBy?: string }

export interface FindingNote {
  observation?: string; evidence?: string; rootCause?: string; action?: string; deadline?: string; comment?: string;
  /** When and by whom the finding was accepted with these notes. */
  acceptedOn?: string; acceptedBy?: string;
  updatedOn?: string; updatedBy?: string;
}
/** 'Exported to finance' is only in data saved before that step was dropped; it reads as Raised. */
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
  ghgFollow: Record<string, GhgFollow>;
  /** Sample data: the yearly GHG records that were changed, by `vessel id|year`, and the share from which Level 2 is given. */
  ghgRecords?: Record<string, GhgRecord>;
  ghgLevel2From?: number;
  /** Finding key (audit id | question or element) → the surveyor's notes on the finding, as in the findings database. */
  findingNotes: Record<string, FindingNote>;
  incentiveProviders: IncentiveProvider[];
  shipBilling: Record<string, ShipBilling>;
  invoiceExtras: Record<string, InvoiceExtra>;
  creditNotes: CreditNote[];
  travelCosts: Record<string, TravelCost>;
  tariffRules: Partial<Record<SchemeKey, TariffRule[]>>;
  /** Ports and countries an administrator added to the lists offered when planning. */
  places: { ports: { name: string; cc: string }[]; countries: Record<string, string> };
  /** Signed in: who else attends, per audit id, until the API stores it. */
  auditPlan: Record<string, { team?: string[] }>;
  /** Per ship: report addresses that replace the usual main contacts (e.g. ships whose reports go to another office). */
  reportMail: Record<string, { emails: string[]; note?: string; by: string; on: string }>;
  /** Per ship: more data from the Access database (gross tonnage, dimensions, call sign …), by field key. */
  shipDetails: Record<string, Record<string, string>>;
  /** Ship Waste module: when the monthly lists were sent to the ports and other stakeholders. */
  /** When the client reminders go out: days before a certificate expires, and before a finding's corrective action is due. */
  reminderRules?: ReminderRules;
  /** Client reminders sent, by `kind|id|milestone`. */
  remindersSent?: Record<string, { on: string; by: string; to: string }>;
  /** Who signs certificates and ship waste reports, with the signature. */
  signatory?: Signatory;
  wasteListsSent: { on: string; by: string; to: string }[];
  /** Inland, Due and overdue: internal comments of inspectors and certification about a ship, by ship id. Never shown to clients. */
  dueComments?: Record<string, DueComment[]>;
  /** Inland, Due and overdue: whether the client was asked for the next inspection and confirmed it, by `ship id|due date`. */
  clientConfirm?: Record<string, ClientConfirm>;
  /** Job title of a staff member, by email address. */
  jobTitles?: Record<string, string>;
  /** What certification ticked in the initial review of an application, by application id. */
  initialReviews?: Record<string, { done: string[]; by: string; on: string }>;
  /** Certificate id → extra events added in the console. */
  certEvents: Record<string, { date: string; kind: 'Extension' | 'Date change' | 'Revoked' | 'Issued' | 'Level change'; note: string;
    /** Level change: the new level and Platinum labels. */
    level?: string; platinum?: PlatinumLabel[];
    /** Extensions (`date` is the new expiry date): when it was recorded, the expiry date before it, and when management decided. */
    on?: string; from?: string; decidedOn?: string }[]>;
  /** Sample data: extension id → what Finance did with it. */
  extensionBilling: Record<string, { status: 'Invoiced' | 'No charge'; on: string; note?: string; net?: number; invoice?: string }>;
}

const EMPTY: OpsState = { leave: [], proposals: [], reports: {}, offline: {}, invoices: {}, invoiceNets: {}, tariffs: {}, amendments: {}, certEvents: {}, extensionBilling: {}, certDispatch: {}, invoiceReminders: {}, levels: {}, platinum: {}, ghg: {}, ghgFollow: {}, findingNotes: {}, incentiveProviders: [], shipBilling: {}, invoiceExtras: {}, creditNotes: [], travelCosts: {}, tariffRules: {}, places: { ports: [], countries: {} }, auditPlan: {}, reportMail: {}, shipDetails: {}, wasteListsSent: [] };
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
  /** Saves a change. False when this browser had no room for it (receipt photos take the most), so nothing was changed. */
  const save = useCallback((fn: (s: OpsState) => OpsState): boolean => {
    const saved = writeStorage(KEY, JSON.stringify(fn(readOps())));
    window.dispatchEvent(new Event(CHANGED));
    return saved;
  }, []);
  return { ops, save };
}

export const newId = () => Math.random().toString(36).slice(2, 9);
