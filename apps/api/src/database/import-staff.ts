import type { PrismaClient, StaffStatus } from '../generated/prisma/client';

/** One row of Supabase's `public.staff` table (supabase/migrations/20261201000000_staff_auth.sql). */
export interface SupabaseStaffRow {
  user_id: string | null;
  name: string;
  email: string;
  roles: string[];
  schemes: string[];
  status: string;
  invited_at: string | Date;
  last_sign_in: string | Date | null;
  decided_by: string | null;
  decided_at: string | Date | null;
  invite_token: string | null;
}

export const SUPABASE_STAFF_QUERY =
  'select user_id, name, email, roles, schemes, status, invited_at, last_sign_in, decided_by, decided_at, invite_token from public.staff order by created_at';

const STATUSES: StaffStatus[] = ['Requested', 'Invited', 'Active', 'Declined', 'Deactivated'];
const date = (v: string | Date | null) => (v ? new Date(v) : null);

export interface ImportResult { added: number; updated: number; skipped: { email: string; reason: string }[] }

/**
 * Copies Supabase's staff list into the API database, matched by email. Running it again updates the copies.
 * Rows that would clash (a sign-in already linked to another email, a second administrator) are skipped and reported.
 */
export async function importStaff(prisma: PrismaClient, rows: SupabaseStaffRow[]): Promise<ImportResult> {
  const res: ImportResult = { added: 0, updated: 0, skipped: [] };
  for (const r of rows) {
    const email = r.email.trim().toLowerCase();
    const status = STATUSES.find((s) => s === r.status);
    if (!status) { res.skipped.push({ email, reason: `unknown status ${r.status}` }); continue; }
    const data = {
      userId: r.user_id, name: r.name, email, roles: r.roles, schemes: r.schemes.filter((s): s is 'sea' | 'inland' => s === 'sea' || s === 'inland'),
      status, invitedAt: date(r.invited_at) ?? new Date(), lastSignIn: date(r.last_sign_in), decidedBy: r.decided_by, decidedAt: date(r.decided_at),
      inviteToken: status === 'Invited' ? r.invite_token : null,
    };
    if (r.user_id) {
      const other = await prisma.staff.findUnique({ where: { userId: r.user_id } });
      if (other && other.email !== email) { res.skipped.push({ email, reason: `sign-in already linked to ${other.email}` }); continue; }
    }
    if (r.roles.includes('admin')) {
      const admin = await prisma.staff.findFirst({ where: { roles: { has: 'admin' } } });
      if (admin && admin.email !== email) { res.skipped.push({ email, reason: `${admin.email} is already the administrator` }); continue; }
    }
    const existing = await prisma.staff.findUnique({ where: { email } });
    await prisma.$transaction(async (tx) => {
      const row = existing ? await tx.staff.update({ where: { email }, data }) : await tx.staff.create({ data });
      await tx.auditLog.create({ data: { action: existing ? 'import-update' : 'import', entity: 'staff', entityId: row.id, after: { email, roles: r.roles, schemes: data.schemes, status, source: 'supabase' } } });
    });
    if (existing) res.updated++; else res.added++;
  }
  return res;
}
