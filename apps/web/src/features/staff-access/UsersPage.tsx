'use client';

import { useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { InfoTip } from '@/components/InfoTip';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Icon } from '@/components/Icon';
import { FilterChip, ListToolbar, SchemeToggle, SearchField, Segments, type SchemeFilter } from '@/components/ListToolbar';
import { PageHead } from '@/components/PageHead';
import { Person } from '@/components/Person';
import { RowMenu } from '@/components/RowMenu';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { staffTwoStep } from '@gaf/auth';
import { fmtDate, TODAY } from '@/lib/format';
import { SCHEMES } from '@/lib/schemes';
import { inviteToken, resetTwoFactor, roleDisplay, roleName, ROLES, useStaff, type StaffStatus, type StaffUser } from '@/lib/staff';
import { UserForm } from './UserForm';

const TONE: Record<StaffStatus, string> = { Active: 'good', Invited: 'warn', Requested: 'warn', Declined: 'bad', Deactivated: 'neutral' };
/** Short scheme tags for the list. */
const TAG: Record<SchemeKey, string> = { sea: 'SEA', inland: 'INL' };
type StatusFilter = 'all' | Exclude<StaffStatus, 'Requested'>;

/** Administrators approve sign-up requests, invite staff, set their roles per workspace, reset two-factor sign-in and deactivate accounts. */
export function UsersPage({ scheme }: { scheme: SchemeKey }) {
  const { S, user, toast } = useWorkspace(scheme);
  const { users, save, error } = useStaff();
  /* Job titles are kept here until the Green Award service stores them with the account. */
  const { ops, save: saveOps } = useOps();
  const jobOf = (u: StaffUser) => ops.jobTitles?.[u.email.toLowerCase()];
  /** Something that takes access away, waiting for a yes. */
  const [asking, setAsking] = useState<{ kind: 'deactivate' | 'decline' | 'delete' | 'reset'; u: StaffUser } | null>(null);
  /** Shows the message only once the change is saved. When it is refused, the banner at the top says why. */
  const commit = async (change: (list: StaffUser[]) => StaffUser[], message: string) => {
    const ok = await save(change);
    if (ok) toast(message); else toast('The change was not saved. The reason is at the top of this page.', 'error');
    return ok;
  };
  /* The list spans both schemes: All · Seagoing · Inland, then the status, the role and a search. */
  const [scope, setScope] = useState<SchemeFilter>('all');
  const [status, setStatusFilter] = useState<StatusFilter>('all');
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<StaffUser | 'new' | null>(null);
  const inScope = users.filter((u) => scope === 'all' || u.schemes.includes(scope));
  const requests = inScope.filter((u) => u.status === 'Requested');
  const needle = q.trim().toLowerCase();
  const matchesText = (u: StaffUser) => !needle || `${u.name} ${u.email} ${jobOf(u) ?? ''}`.toLowerCase().includes(needle);
  const matchesRole = (u: StaffUser) => !role || u.roles.includes(role as StaffUser['roles'][number]);
  /** Accounts in the list (requests have their own card), before the status filter. */
  const listed = inScope.filter((u) => u.status !== 'Requested' && matchesText(u) && matchesRole(u));
  const shown = listed.filter((u) => status === 'all' || u.status === status);
  const sort = useSort<StaffUser>();
  const statusCount = (k: StatusFilter) => listed.filter((u) => k === 'all' || u.status === k).length;
  const statusOptions = (['all', 'Active', 'Invited', 'Deactivated', 'Declined'] as StatusFilter[])
    .filter((k) => k === 'all' || k === 'Active' || k === status || statusCount(k) > 0)
    .map((k) => ({ id: k, label: k === 'all' ? 'All' : k, count: statusCount(k) }));
  const schemeCount = (k: SchemeFilter) => users.filter((u) => u.status !== 'Requested' && (k === 'all' || u.schemes.includes(k))).length;
  const roleOptions = ROLES.filter((r) => users.some((u) => u.roles.includes(r.id))).map((r) => ({ value: r.id, label: roleDisplay(r.id).title }));
  const filtered = scope !== 'all' || status !== 'all' || !!role || !!needle;
  const isMe = (u: StaffUser) => u.name === user.name;

  const inviteLink = (u: StaffUser) => `${window.location.origin}/invite/?token=${inviteToken(u)}`;
  const copyLink = async (u: StaffUser) => {
    try { await navigator.clipboard.writeText(inviteLink(u)); toast(`Copied the invitation link for ${u.name}.`); }
    catch { toast(`Invitation link: ${inviteLink(u)}`); }
  };
  const setStatus = (u: StaffUser, status: StaffStatus, message: string) => commit((list) => list.map((x) => (x.id === u.id ? { ...x, status } : x)), message);

  const remove = (u: StaffUser) => commit((list) => list.filter((x) => x.id !== u.id), `Deleted ${u.name}.`);

  const onSave = async (u: StaffUser, jobTitle?: string) => {
    const before = users.find((x) => x.id === u.id);
    const approved = !!before && (before.status === 'Requested' || before.status === 'Declined') && u.status === 'Active';
    const next = approved ? { ...u, decidedBy: user.name, decidedAt: TODAY } : u;
    setEditing(null);
    const ok = await commit((list) => (before ? list.map((x) => (x.id === u.id ? next : x)) : [...list, next]), approved ? `Approved ${u.name}. They can now sign in to ${u.schemes.map((k) => SCHEMES[k].name).join(' and ')}.`
      : before ? `Saved ${u.name}. New roles apply at their next sign-in.` : `Invitation created for ${u.email}. The link works for 7 days.`);
    if (ok && jobTitle !== undefined) saveOps((o) => ({ ...o, jobTitles: { ...o.jobTitles, [u.email.trim().toLowerCase()]: jobTitle } }));
    if (ok && !before) setLinkFor(u.email.toLowerCase());
  };
  // The newest invitation: its link is shown at the top (the token arrives from the API a moment after saving).
  const [linkFor, setLinkFor] = useState<string | null>(null);
  const fresh = linkFor ? users.find((u) => u.email.toLowerCase() === linkFor && u.status === 'Invited') : undefined;
  const [resetting, setResetting] = useState<string | null>(null);
  const resetAuthenticator = async (u: StaffUser) => {
    setResetting(u.id);
    try {
      await resetTwoFactor(u);
      toast(`Two-step sign-in reset. ${u.name} connects an authenticator app with a QR code at their next sign-in.`);
    } catch (e) {
      toast(`Two-step sign-in was not reset: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setResetting(null);
    }
  };
  const approve = (u: StaffUser) => onSave({ ...u, status: 'Active' });
  const decline = (u: StaffUser) => {
    setEditing(null);
    return commit((list) => list.map((x) => (x.id === u.id ? { ...x, status: 'Declined', decidedBy: user.name, decidedAt: TODAY } : x)), `Declined the request from ${u.name}. They cannot sign in.`);
  };
  const ASK = {
    deactivate: { title: 'Deactivate', confirm: 'Deactivate', text: (n: string) => `${n} can no longer sign in. Their name stays on past ${S.audits.toLowerCase()}, and you can reactivate them later.`, run: (u: StaffUser) => setStatus(u, 'Deactivated', `Deactivated ${u.name}. Their name stays on past ${S.audits.toLowerCase()}.`) },
    decline: { title: 'Decline the request from', confirm: 'Decline', text: (n: string) => `${n} gets an email that the request was not approved, and cannot sign in. You can approve it later.`, run: decline },
    delete: { title: 'Delete', confirm: 'Delete permanently', text: (n: string) => `The account of ${n} is deleted. This cannot be undone. Their name stays in the audit log.`, run: remove },
    reset: { title: 'Reset two-step sign-in of', confirm: 'Reset', text: (n: string) => `The authenticator app ${n} uses now stops working. They connect one again at their next sign-in.`, run: (u: StaffUser) => resetAuthenticator(u) },
  } as const;

  return (
    <>
      <PageHead icon="users" title="Users and roles" sub="Green Award staff accounts. Staff join by invitation from an administrator; roles decide which pages and actions each person gets, per scheme. Deactivated accounts cannot sign in but are kept, so names stay on past audits and in the audit log. Every change here is recorded in the audit log."
        admin={<button className="btn primary" onClick={() => setEditing('new')}><Icon n="plus" s={16} />Invite staff member</button>} />

      {error ? <div className="status-banner bad" role="alert"><span className="sb-ico"><i>!</i></span><span className="sb-msg">{error}</span></div> : null}
      {fresh ? (
        <section className="card" aria-label="Invitation link" style={{ padding: 16, marginBottom: 16 }}>
          <div className="small" style={{ marginBottom: 8 }}><b>Invitation for {fresh.name}</b> ({fresh.email}) <InfoTip label="About the invitation link">We email this link; if the email does not arrive, copy it and send it yourself. It works for 7 days.</InfoTip></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input className="input" readOnly value={inviteLink(fresh)} onFocus={(e) => e.currentTarget.select()} aria-label="Invitation link" style={{ flex: 1, minWidth: 240 }} />
            <button className="btn primary" onClick={() => copyLink(fresh)}>Copy link</button>
            <button className="btn ghost" onClick={() => setLinkFor(null)}>Done</button>
          </div>
        </section>
      ) : null}
      <ListToolbar count={`${shown.length} ${shown.length === 1 ? 'person' : 'people'}`} onClear={filtered ? () => { setScope('all'); setStatusFilter('all'); setRole(''); setQ(''); } : undefined}>
        <SearchField value={q} onChange={setQ} placeholder="Search name or e-mail" />
        <SchemeToggle value={scope} onChange={setScope} counts={{ all: schemeCount('all'), sea: schemeCount('sea'), inland: schemeCount('inland') }} />
        <Segments label="Status" value={status} onChange={setStatusFilter} options={statusOptions} />
        <FilterChip label="Role" value={role} onChange={setRole} options={roleOptions} />
      </ListToolbar>

      {requests.length ? (
        <section className="card requests" aria-labelledby="req-title">
          <div className="card-h">
            <div><h2 id="req-title" className="ph-title">Access requests <span className="pill warn">{requests.length}</span> <InfoTip label="About access requests">Staff who signed up and are waiting for approval. They cannot sign in until you approve them.</InfoTip></h2></div>
          </div>
          <ul className="req-list">
            {requests.map((u) => (
              <li key={u.id}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{u.name}</div>
                  <div className="small muted">{u.email} · requested {fmtDate(u.invitedAt)}</div>
                  <div className="chips" style={{ marginTop: 6, alignItems: 'center' }}>
                    <span className="small muted">Signed up as</span>
                    {u.roles.map((r) => <span key={r} className="tag">{roleName(r, u.schemes)}</span>)}
                    <span className="small muted">in</span>
                    {u.schemes.map((k) => <span key={k} className="tag">{SCHEMES[k].name}</span>)}
                  </div>
                </div>
                <div className="q-actions">
                  <button className="btn sm primary" aria-label={`Approve ${u.name}`} onClick={() => approve(u)}>Approve</button>
                  <button className="btn sm" aria-label={`Review the request from ${u.name}`} onClick={() => setEditing(u)}>Review</button>
                  <button className="btn sm ghost" style={{ color: 'var(--bad)' }} aria-label={`Decline ${u.name}`} onClick={() => setAsking({ kind: 'decline', u })}>Decline</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="tablewrap rl">
        <table className="ux-users">
          <thead><tr>{sort.th('Name', (u) => u.name)}{sort.th('Role', (u) => u.roles.map((r) => roleDisplay(r, u.schemes).title).join(', '))}{sort.th('Schemes', (u) => u.schemes.map((k) => TAG[k]).join(', '))}{sort.th('Status', (u) => u.status)}{sort.th('Last sign-in', (u) => u.lastSignIn)}<th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {sort.rows(shown).map((u) => {
              const live = u.status === 'Active' || u.status === 'Invited';
              const parts = u.roles.map((r) => roleDisplay(r, u.schemes));
              const departments = [...new Set(parts.map((p) => p.department).filter(Boolean))];
              return (
                <tr key={u.id}>
                  <td data-label="Name"><Person large name={u.name} label={<>{u.name}{isMe(u) ? <span className="small muted"> (you)</span> : null}</>}>{jobOf(u) ? <span className="small">{jobOf(u)}</span> : null}<span className="small muted">{u.email}</span></Person></td>
                  <td data-label="Role"><div style={{ fontWeight: 500 }}>{parts.map((p) => p.title).join(', ')}</div>{departments.length ? <div className="small muted">{departments.join(', ')}</div> : null}</td>
                  <td data-label="Schemes"><span className="ux-tags">{u.schemes.map((k) => <span key={k} className="tag mono" title={SCHEMES[k].name}>{TAG[k]}</span>)}</span></td>
                  <td data-label="Status"><span className={`pill status ${TONE[u.status]}`}>{u.status}</span>{u.status === 'Declined' && u.decidedBy ? <div className="small muted">by {u.decidedBy}</div> : null}</td>
                  <td data-label="Last sign-in" className="small num">{u.status === 'Invited' ? `Invited ${fmtDate(u.invitedAt)}` : u.lastSignIn ? fmtDate(u.lastSignIn) : '–'}</td>
                  <td data-label="" className="actions">
                    {live ? <button className="btn sm" aria-label={`Edit ${u.name}`} onClick={() => setEditing(u)}>Edit</button> : null}
                    {u.status === 'Deactivated' ? <button className="btn sm" aria-label={`Reactivate ${u.name}`} onClick={() => void setStatus(u, 'Active', `Reactivated ${u.name}.`)}>Reactivate</button> : null}
                    {u.status === 'Declined' ? <button className="btn sm" aria-label={`Review the request from ${u.name} again`} onClick={() => setEditing(u)}>Review again</button> : null}
                    <RowMenu label={`More actions for ${u.name}`} items={[
                      u.status === 'Invited' && { label: 'Resend invitation', onSelect: () => void commit((l) => l.map((x) => (x.id === u.id ? { ...x, invitedAt: TODAY } : x)), `Sent the invitation to ${u.email} again.`) },
                      u.status === 'Invited' && { label: 'Copy invitation link', onSelect: () => void copyLink(u) },
                      live && { label: 'Change role…', onSelect: () => setEditing(u) },
                      staffTwoStep && u.status === 'Active' && !isMe(u) && !u.roles.includes('admin') && { label: resetting === u.id ? 'Resetting…' : 'Reset two-step sign-in…', disabled: resetting === u.id, onSelect: () => setAsking({ kind: 'reset', u }) },
                      live && { label: `Deactivate ${u.name}…`, danger: true, disabled: isMe(u), reason: isMe(u) ? 'You cannot deactivate yourself.' : undefined, onSelect: () => setAsking({ kind: 'deactivate', u }) },
                      (u.status === 'Deactivated' || u.status === 'Declined') && { label: `Delete ${u.name}…`, danger: true, onSelect: () => setAsking({ kind: 'delete', u }) },
                    ]} />
                  </td>
                </tr>
              );
            })}
            {!shown.length ? <tr><td colSpan={6} className="empty">{users.length ? 'No one matches your search and filters.' : 'No staff accounts yet.'}</td></tr> : null}
          </tbody>
        </table>
      </div>

      {asking ? (
        <ConfirmDialog title={`${ASK[asking.kind].title} ${asking.u.name}?`} confirm={ASK[asking.kind].confirm} danger onClose={() => setAsking(null)} onConfirm={() => ASK[asking.kind].run(asking.u)}>
          {ASK[asking.kind].text(asking.u.name)}
        </ConfirmDialog>
      ) : null}
      {editing ? <UserForm initial={editing === 'new' ? null : editing} defaultScheme={scheme} existing={users} jobTitle={editing === 'new' ? undefined : jobOf(editing)} onClose={() => setEditing(null)} onSave={(u, job) => void onSave(u, job)} onDecline={(u) => setAsking({ kind: 'decline', u })} /> : null}
    </>
  );
}
