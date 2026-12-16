import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { isRoleId } from '@gaf/access';
import type { SchemeKey } from '@gaf/checklist-schema';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { Actor } from '../../auth/actor';
import { Authenticators } from '../../auth/authenticators';
import type { TokenClaims } from '../../auth/token-verifier';
import { DatabaseService } from '../../database/database.service';
import { MailService } from '../../mail/mail.service';
import { staffApproved, staffDeclined, staffInvite } from '../../mail/templates';
import type { Prisma, Staff, StaffStatus } from '../../generated/prisma/client';
import type { ApproveStaffDto, InviteStaffDto, UpdateStaffDto } from './users.dto';

export const INVITE_DAYS = 7;
const DAY = 86_400_000;

/** How the console's sign-in treats a staff account. */
export type StaffAccess = 'active' | 'pending' | 'invited' | 'declined' | 'deactivated' | 'none';
const ACCESS: Record<StaffStatus, StaffAccess> = { Active: 'active', Requested: 'pending', Invited: 'invited', Declined: 'declined', Deactivated: 'deactivated' };

/** What the administrator sees for each person. */
export const staffView = (s: Staff) => ({
  id: s.id, name: s.name, email: s.email, roles: s.roles, schemes: s.schemes, status: s.status,
  invitedAt: s.invitedAt, lastSignIn: s.lastSignIn, decidedBy: s.decidedBy, decidedAt: s.decidedAt,
  linked: !!s.userId, inviteToken: s.status === 'Invited' ? s.inviteToken : null,
});
export type StaffView = ReturnType<typeof staffView>;

/** The fields the audit log keeps for a staff change. */
const snapshot = (s: Staff): Prisma.InputJsonValue => ({ name: s.name, email: s.email, roles: s.roles, schemes: s.schemes, status: s.status });

const inviteExpired = (s: Staff) => s.invitedAt.getTime() < Date.now() - INVITE_DAYS * DAY;

@Injectable()
export class UsersService {
  constructor(
    private readonly database: DatabaseService, private readonly log: AuditLogService, private readonly mail: MailService,
    private readonly authenticators: Authenticators,
  ) {}

  /* Emails go out after the change is saved; a failed email never undoes the change. */
  private async mailInvite(actor: Actor, v: StaffView) {
    if (v.status !== 'Invited' || !v.inviteToken) return;
    // Supabase sends the invitation when it can; otherwise the API's own mail transport does.
    if (await this.authenticators.invite(v.email, v.name, v.inviteToken, this.mail.consoleUrl)) return;
    await this.mail.send(staffInvite({ to: v.email, name: v.name, inviter: actor.name, url: `${this.mail.consoleUrl}/invite/?token=${v.inviteToken}`, days: INVITE_DAYS }));
  }

  private get db() { return this.database.db; }

  /* ---------- administrator ---------- */

  async list(): Promise<StaffView[]> {
    return (await this.db.staff.findMany({ orderBy: { createdAt: 'asc' } })).map(staffView);
  }

  async invite(actor: Actor, dto: InviteStaffDto): Promise<StaffView> {
    const email = dto.email.trim().toLowerCase();
    if (await this.db.staff.findUnique({ where: { email } })) throw new ConflictException('Someone with this email is already on the list.');
    return this.db.$transaction(async (tx) => {
      const row = await tx.staff.create({ data: { name: dto.name.trim(), email, roles: dto.roles, schemes: dto.schemes, status: 'Invited', inviteToken: randomUUID() } });
      await this.log.record(actor, { action: 'invite', entity: 'staff', entityId: row.id, after: snapshot(row) }, tx);
      return staffView(row);
    }).then(async (v) => { await this.mailInvite(actor, v); return v; });
  }

  async update(actor: Actor, id: string, dto: UpdateStaffDto): Promise<StaffView> {
    return this.change(actor, id, 'update', () => ({ name: dto.name?.trim(), roles: dto.roles, schemes: dto.schemes }));
  }

  async approve(actor: Actor, id: string, dto: ApproveStaffDto): Promise<StaffView> {
    return this.change(actor, id, 'approve', (s) => {
      if (s.status !== 'Requested') throw new ConflictException(`Only requests can be approved; this account is ${s.status.toLowerCase()}.`);
      if (!s.userId) throw new ConflictException('This request has no sign-in account yet.');
      return { status: 'Active', name: dto.name?.trim(), roles: dto.roles, schemes: dto.schemes, decidedBy: actor.name, decidedAt: new Date() };
    }).then(async (v) => { await this.mail.send(staffApproved({ to: v.email, name: v.name, url: `${this.mail.consoleUrl}/sign-in/` })); return v; });
  }

  async decline(actor: Actor, id: string): Promise<StaffView> {
    return this.change(actor, id, 'decline', (s) => {
      if (s.status !== 'Requested') throw new ConflictException(`Only requests can be declined; this account is ${s.status.toLowerCase()}.`);
      return { status: 'Declined', decidedBy: actor.name, decidedAt: new Date() };
    }).then(async (v) => { await this.mail.send(staffDeclined({ to: v.email, name: v.name })); return v; });
  }

  async deactivate(actor: Actor, id: string): Promise<StaffView> {
    return this.change(actor, id, 'deactivate', (s) => {
      if (s.status !== 'Active' && s.status !== 'Invited') throw new ConflictException(`This account is ${s.status.toLowerCase()} and cannot be deactivated.`);
      return { status: 'Deactivated', inviteToken: null };
    });
  }

  /** Permanently deletes a deactivated, declined or never-accepted account. The audit log keeps the record of what happened. */
  async remove(actor: Actor, id: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const before = await tx.staff.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('No such staff member.');
      if (before.roles.includes('admin')) throw new ForbiddenException('The administrator account cannot be changed here.');
      if (before.userId && before.userId === actor.userId) throw new ForbiddenException('You cannot change your own account.');
      if (before.status === 'Active') throw new ConflictException('Deactivate this account before deleting it.');
      await tx.staff.delete({ where: { id } });
      await this.log.record(actor, { action: 'delete', entity: 'staff', entityId: id, before: snapshot(before) }, tx);
    });
  }

  /** Gives access back: active again if the person already has a sign-in, otherwise a fresh invitation. */
  async reactivate(actor: Actor, id: string): Promise<StaffView> {
    return this.change(actor, id, 'reactivate', (s) => {
      if (s.status !== 'Deactivated' && s.status !== 'Declined') throw new ConflictException(`This account is ${s.status.toLowerCase()}.`);
      return s.userId
        ? { status: 'Active', decidedBy: actor.name, decidedAt: new Date() }
        : { status: 'Invited', inviteToken: randomUUID(), invitedAt: new Date() };
    }).then(async (v) => { await this.mailInvite(actor, v); return v; });
  }

  /** A new link for an open invitation. The old link stops working. */
  async reinvite(actor: Actor, id: string): Promise<StaffView> {
    return this.change(actor, id, 'reinvite', (s) => {
      if (s.status !== 'Invited') throw new ConflictException('Only open invitations can be sent again.');
      return { inviteToken: randomUUID(), invitedAt: new Date() };
    }).then(async (v) => { await this.mailInvite(actor, v); return v; });
  }

  /**
   * Removes the person's authenticator app, for a new phone or a switch of app. Their next sign-in shows a QR code to
   * connect one again. The administrator's own account is reset on the server instead (scripts/reset-authenticator.ts).
   */
  async resetAuthenticator(actor: Actor, id: string): Promise<{ removed: number }> {
    const row = await this.db.staff.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('No such staff member.');
    if (row.roles.includes('admin')) throw new ForbiddenException('The administrator account cannot be changed here.');
    if (row.userId && row.userId === actor.userId) throw new ForbiddenException('You cannot reset your own two-step sign-in here.');
    if (row.status !== 'Active' || !row.userId) throw new ConflictException('Only active accounts that have signed in have two-step sign-in to reset.');
    const removed = await this.authenticators.reset(row.userId);
    await this.log.record(actor, { action: 'reset-2fa', entity: 'staff', entityId: id, before: snapshot(row), after: { ...(snapshot(row) as object), authenticatorsRemoved: removed } });
    return { removed };
  }

  /** Loads, checks and changes one account in a transaction, with an audit log row. */
  private async change(actor: Actor, id: string, action: string, patch: (s: Staff) => Prisma.StaffUpdateInput): Promise<StaffView> {
    return this.db.$transaction(async (tx) => {
      const before = await tx.staff.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('No such staff member.');
      if (before.roles.includes('admin')) throw new ForbiddenException('The administrator account cannot be changed here.');
      if (before.userId && before.userId === actor.userId) throw new ForbiddenException('You cannot change your own account.');
      const after = await tx.staff.update({ where: { id }, data: patch(before) });
      await this.log.record(actor, { action, entity: 'staff', entityId: id, before: snapshot(before), after: snapshot(after) }, tx);
      return staffView(after);
    });
  }

  /* ---------- the person signing in ---------- */

  /** Status of the signed-in person's staff account, for the console's sign-in. */
  async access(claims: TokenClaims): Promise<{ access: StaffAccess; name?: string }> {
    const row = await this.db.staff.findUnique({ where: { userId: claims.sub } });
    return row ? { access: ACCESS[row.status], name: row.name } : { access: 'none' };
  }

  /**
   * A staff sign-up without a staff record asks for access, or accepts the invitation it signed up from. Name, role and workspaces come from what the person
   * entered at sign-up; the administrator decides. Never gives Administrator, never approves anything.
   */
  async requestAccess(claims: TokenClaims): Promise<{ result: 'requested' | 'accepted' | 'exists' | 'invited' | 'client' }> {
    const meta = claims.meta;
    if ((meta.audience ?? 'staff') !== 'staff') return { result: 'client' };
    const email = claims.email;
    if (!email) throw new ForbiddenException('The sign-in has no email address.');
    if (await this.db.staff.findUnique({ where: { userId: claims.sub } })) return { result: 'exists' };

    const wanted = typeof meta.role === 'string' && meta.role !== 'admin' && isRoleId(meta.role) ? meta.role : 'viewer';
    const asked = Array.isArray(meta.schemes) ? meta.schemes.filter((x): x is SchemeKey => x === 'sea' || x === 'inland') : [];
    const name = (typeof meta.name === 'string' && meta.name.trim()) || email.split('@')[0];

    return this.db.$transaction(async (tx) => {
      const existing = await tx.staff.findUnique({ where: { email } });
      if (existing?.userId) return { result: 'exists' as const };
      if (existing?.status === 'Invited') {
        // Signed up from the invitation link: the link's token was saved with the account. Accept it now.
        if (existing.inviteToken && meta.invite_token === existing.inviteToken && !inviteExpired(existing)) {
          const after = await tx.staff.update({ where: { id: existing.id }, data: { userId: claims.sub, status: 'Active', inviteToken: null } });
          await this.log.record(null, { action: 'accept-invite', entity: 'staff', entityId: existing.id, before: snapshot(existing), after: { ...(snapshot(after) as object), userId: claims.sub } }, tx);
          return { result: 'accepted' as const };
        }
        return { result: 'invited' as const };
      }
      const row = existing
        // Someone already on the list signing up on their own still needs an administrator to approve them.
        ? await tx.staff.update({ where: { id: existing.id }, data: { userId: claims.sub, status: 'Requested', invitedAt: new Date() } })
        : await tx.staff.create({ data: { userId: claims.sub, email, name, roles: [wanted], schemes: asked.length ? [...new Set(asked)] : ['sea'], status: 'Requested' } });
      await this.log.record(null, { action: 'request', entity: 'staff', entityId: row.id, after: { ...(snapshot(row) as object), userId: claims.sub } }, tx);
      return { result: 'requested' as const };
    });
  }

  /** Name and email for a valid invitation link, for the invitation page. */
  async readInvite(token: string): Promise<{ name: string; email: string }> {
    const row = await this.db.staff.findUnique({ where: { inviteToken: token } });
    if (!row || row.status !== 'Invited' || inviteExpired(row)) throw new NotFoundException('This invitation link is not valid or has expired.');
    return { name: row.name, email: row.email };
  }

  /** Links the new sign-in to the invitation and activates the account. The sign-in email must match the invitation. */
  async acceptInvite(claims: TokenClaims, token: string): Promise<StaffView> {
    return this.db.$transaction(async (tx) => {
      const row = await tx.staff.findUnique({ where: { inviteToken: token } });
      if (!row || row.status !== 'Invited' || inviteExpired(row)) throw new NotFoundException('This invitation link is not valid or has expired.');
      if (row.email !== claims.email) throw new ForbiddenException('Sign in with the email address the invitation was sent to.');
      if (await tx.staff.findUnique({ where: { userId: claims.sub } })) throw new ConflictException('This sign-in already belongs to a staff account.');
      const after = await tx.staff.update({ where: { id: row.id }, data: { userId: claims.sub, status: 'Active', inviteToken: null } });
      await this.log.record(null, { action: 'accept-invite', entity: 'staff', entityId: row.id, before: snapshot(row), after: { ...(snapshot(after) as object), userId: claims.sub } }, tx);
      return staffView(after);
    });
  }

  async touchSignIn(actor: Actor): Promise<void> {
    await this.db.staff.update({ where: { id: actor.staffId }, data: { lastSignIn: new Date() } });
  }
}
