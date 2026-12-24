'use client';

/**
 * GAF staff accounts and their roles. With Supabase configured they live in the Green Award API, which lets only
 * the administrator change them; otherwise in this browser, for the mock sign-in.
 * There is no staff sign-up: an administrator invites each person on Users and roles.
 */
import { useCallback, useEffect, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { api, ApiError, getSupabase, supabaseConfigured, type StaffAccess } from '@gaf/auth';
import { readJson, writeStorage } from './storage';
import { TODAY } from './format';
import type { User } from './schemes';
import { permissionsFor } from './access';
import { readPreview } from './preview';
import { callsFor } from './staff-sync';
import { isHiddenRole } from './role-visibility';

import type { RoleId } from '@gaf/access';
import { sampleDay } from './sample-date';
export type { RoleId };

/**
 * Roles, named after GAF's own organisation as recorded in its seagoing certification database (table "employees"):
 * the four departments (Management; Surveys and Office Audits; Certification and Research; Business Support Unit)
 * and the job titles in them (Executive Director, Survey Manager, Surveyor, Inspector Inland Shipping, Certification Manager,
 * Certification Officer, Research Officer, Financial Administrator / Bookkeeper …).
 * Research is a role of its own, apart from Certification: it may not issue certificates.
 * Each role is shown as its department with the job title in brackets. Administrator, Office Auditor and Viewer are
 * platform roles without a job title in that table. The ids are stored with each account, so they stay as they are.
 */
export const DEPARTMENTS = ['Management', 'Surveys and Office Audits', 'Certification', 'Research', 'Business Support Unit'] as const;
export type Department = (typeof DEPARTMENTS)[number];
export const ROLES: { id: RoleId; name: string; department: Department; description: string }[] = [
  { id: 'admin', name: 'Management (Administrator)', department: 'Management', description: 'Everything, including users, roles and checklists, except planning audits' },
  { id: 'cert-manager', name: 'Management (Certification Manager)', department: 'Management', description: 'Plans, reviews and approves audits; issues certificates' },
  { id: 'cert-officer', name: 'Certification (Certification Officer)', department: 'Certification', description: 'Registers ships and companies, handles applications, plans audits; reviews, sends, extends and withdraws certificates' },
  { id: 'surveyor', name: 'Surveys and Office Audits (Surveyor / Inspector Inland Shipping)', department: 'Surveys and Office Audits', description: 'Ship surveys on board (inland: vessel inspections); plans and assigns own surveys; own planning, agendas, notes and reports' },
  { id: 'office-auditor', name: 'Surveys and Office Audits (Office Auditor)', department: 'Surveys and Office Audits', description: 'Office audits of the ship manager (inland: office review); plans and assigns own audits; same tools as surveyors' },
  { id: 'research', name: 'Research (Research Officer)', department: 'Research', description: 'Checklists and requirements; statistics, benchmarking, CO₂ data and GHG labels; reads certificates but cannot issue them' },
  { id: 'business', name: 'Business Support Unit', department: 'Business Support Unit', description: 'Certificate amendments to incentive providers; reads audits and invoices' },
  { id: 'finance', name: 'Business Support Unit (Financial administrator)', department: 'Business Support Unit', description: 'All rights concerning invoices: raise, export to finance, mark paid, reminders and tariffs; reads ships and certificates' },
  { id: 'viewer', name: 'Management (Viewer)', department: 'Management', description: 'Read-only dashboards' },
];
/** The role's name. Given one scheme, a surveyor gets the job title used there: Surveyor (Seagoing) or Inspector Inland Shipping (Inland). */
export const roleName = (id: RoleId, schemes: readonly SchemeKey[] = []) => {
  if (id === 'surveyor' && schemes.length === 1) return `Surveys and Office Audits (${schemes[0] === 'inland' ? 'Inspector Inland Shipping' : 'Surveyor'})`;
  return ROLES.find((r) => r.id === id)?.name ?? id;
};
/**
 * For lists: the job title first, the department apart (shown muted). "Management (Certification Manager)" gives
 * { title: 'Certification Manager', department: 'Management' }; a role without a title gives its name and no department.
 */
export const roleDisplay = (id: RoleId, schemes: readonly SchemeKey[] = []): { title: string; department?: string } => {
  const m = /^(.*) \((.*)\)$/.exec(roleName(id, schemes));
  return m ? { title: m[2], department: m[1] } : { title: roleName(id, schemes) };
};
/** Roles staff can ask for when they sign up. Administrator is only ever given by another administrator. */
/** Roles shown in the console's lists right now (see role-visibility.ts). */
export const VISIBLE_ROLES = ROLES.filter((r) => !isHiddenRole(r.id));
export const SIGN_UP_ROLES = VISIBLE_ROLES.filter((r) => r.id !== 'admin');

/** The one administrator. Nobody else can be given the Administrator role. */
export const ADMIN_EMAIL = 'mardimanisha101@gmail.com';
export const isAdminAccount = (email: string) => email.trim().toLowerCase() === ADMIN_EMAIL;
/** Roles an administrator can give other staff (everything except Administrator). */
export const ASSIGNABLE_ROLES = SIGN_UP_ROLES;
/** Sample administrator from earlier versions, removed from saved lists. */
const RETIRED = ['anna.visser@example.org', 'manisha.mardi@example.org', 'mardimaninsha101@gmail.com'];

/** Requested: signed up, waiting for an administrator. Declined: request not approved. */
export type StaffStatus = 'Requested' | 'Invited' | 'Active' | 'Declined' | 'Deactivated';

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  roles: RoleId[];
  schemes: SchemeKey[];
  status: StaffStatus;
  /** Date the invitation was sent or the account was requested. */
  invitedAt: string;
  lastSignIn?: string;
  /** Who approved or declined a request, and when. */
  decidedBy?: string;
  decidedAt?: string;
  /** One-time invitation token (from the API); the invitation link carries it. */
  inviteToken?: string;
}

/** Invitation links carry a one-time token: a random one from the database, or a readable one for the mock. */
export const inviteToken = (u: StaffUser) => u.inviteToken ?? `inv_${encodeURIComponent(u.email.trim().toLowerCase())}`;

const SEED: StaffUser[] = [
  { id: 's1', name: 'Sample Administrator', email: 'admin@example.org', roles: ['admin'], schemes: ['sea', 'inland'], status: 'Active', invitedAt: sampleDay('2026-01-12'), lastSignIn: TODAY },
  { id: 's2', name: 'Sofia Marino', email: 'sofia.marino@example.org', roles: ['cert-manager'], schemes: ['sea'], status: 'Active', invitedAt: sampleDay('2026-01-12'), lastSignIn: sampleDay('2026-11-23') },
  { id: 's3', name: 'Rahul Menon', email: 'rahul.menon@example.org', roles: ['surveyor'], schemes: ['sea'], status: 'Active', invitedAt: sampleDay('2026-02-03'), lastSignIn: sampleDay('2026-11-21') },
  { id: 's4', name: 'Grace Okafor', email: 'grace.okafor@example.org', roles: ['surveyor'], schemes: ['sea'], status: 'Active', invitedAt: sampleDay('2026-02-03'), lastSignIn: sampleDay('2026-11-18') },
  { id: 's5', name: 'Femke de Graaf', email: 'femke.degraaf@example.org', roles: ['cert-manager', 'surveyor'], schemes: ['inland'], status: 'Active', invitedAt: sampleDay('2026-01-20'), lastSignIn: sampleDay('2026-11-22') },
  { id: 's6', name: 'Lukas Becker', email: 'lukas.becker@example.org', roles: ['surveyor'], schemes: ['inland'], status: 'Active', invitedAt: sampleDay('2026-03-09'), lastSignIn: sampleDay('2026-11-21') },
  { id: 's7', name: 'Pieter Jansen', email: 'pieter.jansen@example.org', roles: ['research'], schemes: ['sea', 'inland'], status: 'Active', invitedAt: sampleDay('2026-04-14'), lastSignIn: sampleDay('2026-11-10') },
  { id: 's8', name: 'Maria Santos', email: 'maria.santos@example.org', roles: ['business'], schemes: ['sea', 'inland'], status: 'Invited', invitedAt: sampleDay('2026-11-20') },
  { id: 's10', name: 'Daan Smit', email: 'daan.smit@example.org', roles: ['cert-officer'], schemes: ['sea', 'inland'], status: 'Active', invitedAt: sampleDay('2026-02-10'), lastSignIn: sampleDay('2026-11-23') },
  { id: 's12', name: 'Erik Lindqvist', email: 'erik.lindqvist@example.org', roles: ['office-auditor'], schemes: ['sea'], status: 'Active', invitedAt: sampleDay('2026-03-02'), lastSignIn: sampleDay('2026-11-19') },
  { id: 's13', name: 'Lotte Vermeer', email: 'lotte.vermeer@example.org', roles: ['finance'], schemes: ['sea', 'inland'], status: 'Active', invitedAt: sampleDay('2026-05-18'), lastSignIn: sampleDay('2026-11-20') },
  { id: 's11', name: 'Noor Hassan', email: 'noor.hassan@example.org', roles: ['viewer'], schemes: ['sea', 'inland'], status: 'Active', invitedAt: sampleDay('2026-05-04'), lastSignIn: sampleDay('2026-11-15') },
  { id: 's9', name: 'Jan de Vries', email: 'jan.devries@example.org', roles: ['surveyor'], schemes: ['inland'], status: 'Requested', invitedAt: sampleDay('2026-11-30') },
];

const KEY = 'gaf-staff-v1';
const CHANGED = 'gaf-staff-changed';

/* ---------- Green Award API ---------- */
// With Supabase configured, staff accounts live in the API (apps/api, routes /v1/users and /v1/me).
// Supabase only does the sign-in. The screens below are unchanged; each change is sent as the matching API action.

interface ApiStaff {
  id: string; name: string; email: string; roles: RoleId[]; schemes: SchemeKey[]; status: StaffStatus;
  invitedAt: string; lastSignIn: string | null; decidedBy: string | null; decidedAt: string | null; inviteToken: string | null;
}
interface ApiMe { id: string; name: string; email: string; roles: RoleId[]; schemes: SchemeKey[]; permissions: string[] }

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : undefined);
const fromApi = (r: ApiStaff): StaffUser => ({
  id: r.id, name: r.name, email: r.email, roles: r.roles, schemes: r.schemes, status: r.status, invitedAt: day(r.invitedAt) ?? '',
  lastSignIn: day(r.lastSignIn), decidedBy: r.decidedBy ?? undefined, decidedAt: day(r.decidedAt), inviteToken: r.inviteToken ?? undefined,
});
const fromMe = (m: ApiMe): StaffUser => ({ id: m.id, name: m.name, email: m.email, roles: m.roles, schemes: m.schemes, status: 'Active', invitedAt: '' });

let remote: StaffUser[] | null = null;
/* The signed-in person's own account, kept on this device so the console still opens with no connection. Only for showing
   the right menus offline: the API checks every change again when it is sent. Removed at sign-out. */
const ME_KEY = 'gaf-me-v1';
export const clearOfflineAccount = () => { try { localStorage.removeItem(ME_KEY); } catch { /* storage blocked */ } };
let remoteError: string | null = null;

/** Loads the signed-in person's account, and the whole list for whoever may manage users. No-op for the mock. */
export async function loadStaff(): Promise<void> {
  if (!getSupabase() || readPreview()) return;
  try {
    const me = await api<ApiMe>('/me');
    writeStorage(ME_KEY, JSON.stringify(fromMe(me)));
    remote = me.permissions.includes('users.manage') ? (await api<ApiStaff[]>('/users')).map(fromApi) : [fromMe(me)];
    remoteError = null; // the API answered: drop an earlier "could not reach" message
  } catch (e) {
    // Not signed in, not approved, or the API cannot be reached: no staff account to show.
    // No connection: keep what is loaded, or the account saved on this device at the last sign-in.
    const saved = readJson<StaffUser>(ME_KEY);
    remote = e instanceof ApiError && e.status === 0 ? remote ?? (saved ? [saved] : []) : [];
    if (e instanceof ApiError && e.status === 0) remoteError = e.message;
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGED));
}

/** Sends what changed in the list to the API, then reloads it. The API refuses changes from anyone without users.manage. */
async function syncRemote(next: StaffUser[]): Promise<boolean> {
  const before = remote ?? [];
  remote = next;
  window.dispatchEvent(new Event(CHANGED));
  const errors: string[] = [];
  for (const gone of before.filter((b) => !next.some((u) => u.id === b.id))) {
    try { await api(`/users/${gone.id}`, { method: 'DELETE' }); } catch (e) { errors.push(e instanceof Error ? e.message : String(e)); }
  }
  for (const u of next) {
    for (const [path, method, body] of callsFor(before.find((x) => x.id === u.id), u)) {
      try { await api(path, { method, body }); } catch (e) { errors.push(e instanceof Error ? e.message : String(e)); break; }
    }
  }
  const failed = errors.length ? `The change was not saved: ${errors[0]}` : null;
  remoteError = failed;
  await loadStaff();
  // loadStaff clears the message when the API answers; a refused change must stay visible.
  if (failed) { remoteError = failed; window.dispatchEvent(new Event(CHANGED)); }
  return !failed;
}

/* ---------- list ---------- */

/** The staff list: from the API when Supabase sign-in is configured, otherwise this browser's list (the sample list until something is saved). */
export const readStaff = (): StaffUser[] => {
  if (supabaseConfigured && !readPreview()) return remote ?? [];
  const saved = readJson<StaffUser[]>(KEY);
  if (!saved) return SEED;
  // Sample accounts added after this browser saved its list still appear.
  const all = [...saved, ...SEED.filter((s) => !saved.some((u) => u.email === s.email))];
  return all
    .filter((u) => !RETIRED.includes(u.email.toLowerCase()))
    .map((u) => {
      // Only the one administrator keeps the Administrator role, and that account always stays active.
      if (isAdminAccount(u.email)) return { ...u, status: 'Active' as const, roles: u.roles.includes('admin') ? u.roles : ['admin' as const, ...u.roles] };
      if (!u.roles.includes('admin')) return u;
      const roles = u.roles.filter((r) => r !== 'admin');
      return { ...u, roles: roles.length ? roles : ['viewer' as const] };
    });
};
/** Resolves to true once the change is saved, so a success message is only shown when it is true. */
const writeStaff = async (list: StaffUser[]): Promise<boolean> => {
  if (supabaseConfigured && !readPreview()) return syncRemote(list);
  writeStorage(KEY, JSON.stringify(list));
  // Other components showing the list (the sidebar badge) refresh straight away.
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGED));
  return true;
};
export const findStaff = (email: string) => readStaff().find((u) => u.email.toLowerCase() === email.trim().toLowerCase());

/**
 * Removes the person's authenticator app (new phone, or a switch of authenticator app). Their next sign-in
 * shows a QR code to connect one again. Nothing to do for the mock sign-in or a role preview.
 */
export async function resetTwoFactor(u: StaffUser): Promise<void> {
  if (!supabaseConfigured || readPreview()) return;
  await api(`/users/${u.id}/reset-2fa`, { method: 'POST' });
}

const ACCESS: Record<StaffStatus, StaffAccess> = { Active: 'active', Requested: 'pending', Declined: 'declined', Invited: 'invited', Deactivated: 'deactivated' };
/** Tells the mock sign-in which staff are approved (see `setMockStaffDirectory` in @gaf/auth). */
export const staffAccess = (email: string): StaffAccess => { const u = findStaff(email); return u ? ACCESS[u.status] : 'unknown'; };

/** What the console needs about the signed-in staff member. */
export const toUser = (u: StaffUser): User => ({
  id: u.id, name: u.name, role: u.roles.map((r) => roleName(r, u.schemes)).join(', '), schemes: u.schemes, admin: u.roles.includes('admin'),
  roles: u.roles, perms: permissionsFor(u.roles),
});

export function useStaff() {
  const [users, setUsers] = useState<StaffUser[]>(supabaseConfigured ? [] : SEED);
  // (In a role preview the sample list is used and nothing is sent to the API.)
  const [error, setError] = useState<string | null>(null);
  // Saved changes are read after mount so the pre-built page and the first render match.
  useEffect(() => {
    const refresh = () => { setUsers(readStaff()); setError(remoteError); };
    refresh();
    void loadStaff();
    // New sign-ups happen elsewhere: reload from the API when the window is back in view and every 20 s while it is.
    const reload = () => { if (document.visibilityState === 'visible') void loadStaff(); };
    const timer = supabaseConfigured ? window.setInterval(reload, 20_000) : undefined;
    if (supabaseConfigured) { window.addEventListener('focus', reload); document.addEventListener('visibilitychange', reload); }
    window.addEventListener(CHANGED, refresh);
    window.addEventListener('storage', refresh); // another tab, e.g. a sign-up
    return () => {
      window.removeEventListener(CHANGED, refresh); window.removeEventListener('storage', refresh);
      window.clearInterval(timer); window.removeEventListener('focus', reload); document.removeEventListener('visibilitychange', reload);
    };
  }, []);
  const save = useCallback((fn: (u: StaffUser[]) => StaffUser[]) => writeStaff(fn(readStaff())), []);
  return { users, save, error };
}
