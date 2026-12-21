/**
 * Role preview: look at the console as any role without signing in, using the sample data.
 * Open /preview/ (or /preview/<role>/). Also on the live site, next to the real sign-in, until a build is made with
 * NEXT_PUBLIC_ROLE_PREVIEW=false (next.config.ts). It skips sign-in: ships, companies and certificates come from the
 * database through the API's open register route (public-register.ts, as Green Award asked); everything else is sample data.
 * The preview lives in this browser tab only (session storage) and never reads or writes the real staff list.
 */
import type { SchemeKey } from '@gaf/checklist-schema';
import { permissionsFor } from './access';
import type { User } from './schemes';
import { roleName, type RoleId } from './staff';
import { isHiddenRole } from './role-visibility';

/** A review build: the live site opens on the role picker, and people not signed in are sent there instead of to sign-in. */
export const REVIEW_SITE = process.env.NEXT_PUBLIC_ROLE_PREVIEW === 'true';
export const PREVIEW_ENABLED = process.env.NODE_ENV !== 'production' || REVIEW_SITE;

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

/**
 * True in the app installed on a phone or desktop (opened from its icon, not in a browser tab). The installed app
 * forgets the tab's session storage each time it is closed, so there the chosen role is kept on the device instead,
 * until "Exit preview". In a browser tab it stays per tab, so it never outlives the tab next to a real sign-in.
 */
function installedApp(): boolean {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  } catch { return false; }
}

export function readPreview(): RoleId | null {
  if (!PREVIEW_ENABLED) return null;
  try {
    const v = sessionStorage.getItem(KEY) ?? (installedApp() ? localStorage.getItem(KEY) : null);
    return v && isRoleId(v) ? v : null;
  } catch { return null; }
}
export function startPreview(role: RoleId) {
  try { sessionStorage.setItem(KEY, role); if (installedApp()) localStorage.setItem(KEY, role); } catch { /* storage blocked */ }
}
export function stopPreview() {
  try { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

/** The signed-in user the console uses while previewing a role. */
export function previewUser(role: RoleId, scheme: SchemeKey = 'sea'): User {
  return {
    id: `preview-${role}`, name: PEOPLE[role][scheme], role: `${roleName(role, [scheme])} (preview)`, schemes: ['sea', 'inland'],
    admin: role === 'admin', roles: [role], perms: permissionsFor([role]),
  };
}
