/**
 * Role preview: look at the console as any role without signing in, using the sample data.
 * Open /preview/ (or /preview/<role>/). Only available in local development, or in a build made with
 * NEXT_PUBLIC_ROLE_PREVIEW=true — never on the live site, because it skips sign-in.
 * The preview lives in this browser tab only (session storage) and never reads or writes the real staff list.
 */
import type { SchemeKey } from '@gaf/checklist-schema';
import { permissionsFor } from './access';
import type { User } from './schemes';
import { roleName, type RoleId } from './staff';
import { isHiddenRole } from './role-visibility';

export const PREVIEW_ENABLED = process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_ROLE_PREVIEW === 'true';

/** Sample person shown for each role, so "my audits" and assigned work have something in them. */
const PEOPLE: Record<RoleId, Record<SchemeKey, string>> = {
  admin: { sea: 'Administrator (preview)', inland: 'Administrator (preview)' },
  'cert-manager': { sea: 'Sofia Marino', inland: 'Femke de Graaf' },
  'cert-officer': { sea: 'Daan Smit', inland: 'Daan Smit' },
  surveyor: { sea: 'Rahul Menon', inland: 'Lukas Becker' },
  'office-auditor': { sea: 'Erik Lindqvist', inland: 'Erik Lindqvist' },
  research: { sea: 'Pieter Jansen', inland: 'Pieter Jansen' },
  business: { sea: 'Maria Santos', inland: 'Maria Santos' },
  finance: { sea: 'Lotte Vermeer', inland: 'Lotte Vermeer' },
  viewer: { sea: 'Noor Hassan', inland: 'Noor Hassan' },
};

export const PREVIEW_ROLES = (Object.keys(PEOPLE) as RoleId[]).filter((r) => !isHiddenRole(r));
export const isRoleId = (v: string): v is RoleId => (PREVIEW_ROLES as string[]).includes(v);

const KEY = 'gaf-preview';

export function readPreview(): RoleId | null {
  if (!PREVIEW_ENABLED) return null;
  try { const v = sessionStorage.getItem(KEY); return v && isRoleId(v) ? v : null; } catch { return null; }
}
export function startPreview(role: RoleId) {
  try { sessionStorage.setItem(KEY, role); } catch { /* storage blocked */ }
}
export function stopPreview() {
  try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

/** The signed-in user the console uses while previewing a role. */
export function previewUser(role: RoleId, scheme: SchemeKey = 'sea'): User {
  return {
    id: `preview-${role}`, name: PEOPLE[role][scheme], role: `${roleName(role)} (preview)`, schemes: ['sea', 'inland'],
    admin: role === 'admin', roles: [role], perms: permissionsFor([role]),
  };
}
