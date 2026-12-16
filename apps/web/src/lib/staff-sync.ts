import type { StaffUser } from './staff';

/**
 * Turns a change made on Users and roles into the matching Green Award API actions (approve, decline, deactivate,
 * reactivate, resend invitation, edit). Kept apart from staff.ts so it has no browser or Supabase dependencies.
 */
export type StaffCall = [path: string, method: 'POST' | 'PATCH', body?: unknown];

const same = (a: StaffUser, b: StaffUser) =>
  a.name.trim() === b.name.trim() && a.roles.join() === b.roles.join() && a.schemes.join() === b.schemes.join();
const fields = (u: StaffUser) => ({ name: u.name.trim(), roles: u.roles, schemes: u.schemes });

/** The API calls that turn `prev` into `next` for one person, in order. */
export function callsFor(prev: StaffUser | undefined, next: StaffUser): StaffCall[] {
  if (!prev) return [['/users', 'POST', { ...fields(next), email: next.email.trim().toLowerCase() }]];
  const id = `/users/${next.id}`;
  const out: StaffCall[] = [];
  let fieldsSent = false;
  if (prev.status !== next.status) {
    if (prev.status === 'Requested' && next.status === 'Active') { out.push([`${id}/approve`, 'POST', fields(next)]); fieldsSent = true; }
    else if (prev.status === 'Requested' && next.status === 'Declined') out.push([`${id}/decline`, 'POST']);
    else if (next.status === 'Deactivated') out.push([`${id}/deactivate`, 'POST']);
    else if (prev.status === 'Deactivated' || prev.status === 'Declined') out.push([`${id}/reactivate`, 'POST']);
  } else if (next.status === 'Invited' && prev.invitedAt !== next.invitedAt) {
    out.push([`${id}/reinvite`, 'POST']);
  }
  if (!fieldsSent && !same(prev, next)) out.push([id, 'PATCH', fields(next)]);
  return out;
}

