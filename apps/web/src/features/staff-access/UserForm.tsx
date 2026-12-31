'use client';

import { Req } from '@/components/Req';
import { useState, type FormEvent } from 'react';
import { emailError, staffTwoStep } from '@gaf/auth';
import type { SchemeKey } from '@gaf/checklist-schema';
import { FieldTip, InfoTip } from '@/components/InfoTip';
import { useDialog } from '@/components/use-dialog';
import { fmtDate, TODAY } from '@/lib/format';
import { SCHEMES, SCHEME_KEYS } from '@/lib/schemes';
import { ASSIGNABLE_ROLES, isAdminAccount, ROLES, roleName, VISIBLE_ROLES, type RoleId, type StaffUser } from '@/lib/staff';

/** Drawer to invite a staff member, change their roles and workspaces, or review a sign-up request. */
export function UserForm({ initial, defaultScheme, existing, jobTitle, onClose, onSave, onDecline }: {
  initial: StaffUser | null; defaultScheme: SchemeKey; existing: StaffUser[]; /** The job title on record. */ jobTitle?: string; onClose: () => void; onSave: (u: StaffUser, jobTitle: string) => void;
  /** Review mode only: turn the request down. */
  onDecline?: (u: StaffUser) => void;
}) {
  const review = initial?.status === 'Requested' || initial?.status === 'Declined';
  const [name, setName] = useState(initial?.name ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [job, setJob] = useState(jobTitle ?? '');
  const [roles, setRoles] = useState<RoleId[]>(initial?.roles ?? []);
  const [schemes, setSchemes] = useState<SchemeKey[]>(initial?.schemes ?? [defaultScheme]);
  const [error, setError] = useState('');
  const box = useDialog<HTMLFormElement>(onClose);
  const toggle = <T,>(setter: React.Dispatch<React.SetStateAction<T[]>>, v: T) => setter((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Enter the person’s full name.');
    const em = emailError(email);
    if (em) return setError(em);
    if (!initial && existing.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) return setError('Someone with this email already has an account or invitation.');
    if (!roles.length) return setError('Choose at least one role.');
    if (!schemes.length) return setError('Choose at least one scheme.');
    onSave(initial
      ? { ...initial, name: name.trim(), roles, schemes, ...(review ? { status: 'Active' as const } : {}) }
      : { id: `s-${email.trim().toLowerCase()}`, name: name.trim(), email: email.trim(), roles, schemes, status: 'Invited', invitedAt: TODAY }, job.trim());
  };

  return (
    <div className="drawer-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className={`drawer ws-${defaultScheme}`} onSubmit={submit} aria-label={review ? 'Review access request' : initial ? 'Edit user' : 'Invite staff member'} role="dialog" aria-modal="true" ref={box}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 className="ph-title">{review ? 'Review access request' : initial ? `Edit ${initial.name}` : 'Invite staff member'}{!initial ? <InfoTip label="About inviting">They get an email with a link to set a password{staffTwoStep ? ' and an authenticator app' : ''}. If email is not working, copy the link after sending and share it yourself. It works for 7 days.</InfoTip> : null}</h2>
          <button type="button" className="btn sm ghost" onClick={onClose}>Close</button>
        </div>
        {review && initial ? (
          <p className="small muted">
            {initial.name} asked for access on {fmtDate(initial.invitedAt)} as <b>{initial.roles.map((r) => roleName(r, initial.schemes)).join(', ')}</b>.
            {initial.status === 'Declined' ? ' The request was declined earlier; you can still approve it.' : ''} Adjust the roles or schemes if needed, then approve. They can sign in straight away.
          </p>
        ) : null}
        <div className="field"><label htmlFor="u-name">Full name<Req /></label><input className="input" id="u-name" aria-required="true" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label htmlFor="u-email">Work email{initial ? null : <Req />}</label><input className="input" id="u-email" type="email" autoComplete="off" value={email} disabled={!!initial} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="field"><label htmlFor="u-job">Job title</label><input className="input" id="u-job" autoComplete="off" maxLength={80} placeholder="For example Certification Officer" value={job} onChange={(e) => setJob(e.target.value)} /><FieldTip>For information only: the roles below decide what the person can do.</FieldTip></div>
        <fieldset className="af-group">
          <legend>Roles<Req /> <InfoTip label="About roles">The platform has one administrator. The role {ROLES[0].name} cannot be given to other staff.</InfoTip></legend>
          <div style={{ display: 'grid', gap: 8 }}>
            {/* Hidden roles only show for someone who already has one, so saving does not silently remove it. */}
            {(initial && isAdminAccount(initial.email) ? VISIBLE_ROLES : ROLES.filter((r) => ASSIGNABLE_ROLES.includes(r) || initial?.roles.includes(r.id))).map((r) => (
              <label key={r.id} className={`af-check${roles.includes(r.id) ? ' on' : ''}`}>
                <input type="checkbox" id={`role-${r.id}`} checked={roles.includes(r.id)} disabled={r.id === 'admin'} onChange={() => toggle(setRoles, r.id)} />
                <span><b>{r.name}</b><br /><span className="small muted">{r.description}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="af-group">
          <legend>Schemes<Req /></legend>
          <div className="af-checks">
            {SCHEME_KEYS.map((k) => (
              <label key={k} className={`af-check${schemes.includes(k) ? ' on' : ''}`}>
                <input type="checkbox" id={`ws-${k}`} checked={schemes.includes(k)} onChange={() => toggle(setSchemes, k)} />
                <span><b>{SCHEMES[k].name}</b></span>
              </label>
            ))}
          </div>
        </fieldset>
        {error ? <div className="pill bad" role="alert" style={{ justifySelf: 'start' }}>{error}</div> : null}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="submit" className="btn primary">{review ? 'Approve access' : initial ? 'Save changes' : 'Send invitation'}</button>
          {review && initial && onDecline && initial.status !== 'Declined' ? <button type="button" className="btn" style={{ color: 'var(--bad)' }} onClick={() => onDecline(initial)}>Decline</button> : null}
          <button type="button" className="btn cancel" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
