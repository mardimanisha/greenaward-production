'use client';

import { Req } from '@/components/Req';
import { useState } from 'react';
import { useSort } from '@/components/useSort';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { ContactInfo, ContactInput } from '@/lib/api-data';

const BLANK = { name: '', role: '', email: '', phone: '' };

/**
 * Who to reach about one ship or vessel. These are separate from the company's contacts: a ship without any
 * falls back to the company's main contact (shown below the list).
 */
export function VesselContacts({ title, contacts, fallback, canEdit, busy, embedded, unit = 'Ship', emailOptional, note, onAdd, onUpdate, onRemove, onClose }: {
  title: string;
  contacts: ContactInfo[];
  /** The company's main contact, used while the ship has none of its own. */
  fallback?: ContactInfo;
  canEdit: boolean;
  busy: boolean;
  onAdd: (c: ContactInput) => void;
  onUpdate: (id: string, c: Partial<ContactInput>) => void;
  onRemove: (id: string) => void;
  /** Shown inside the ship's edit form: no card or close button. */
  embedded?: boolean;
  /** "Ship" or "Vessel". */
  unit?: string;
  /** The company's own contacts may have a phone number only. */
  emailOptional?: boolean;
  /** A line under the heading. */
  note?: string;
  onClose?: () => void;
}) {
  /** null: no form; 'new': adding; otherwise the id being edited. */
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [v, setV] = useState(BLANK);
  const [removing, setRemoving] = useState<ContactInfo | null>(null);
  const open = (c?: ContactInfo) => { setEditing(c ? c.id : 'new'); setV(c ? { name: c.name, role: c.role ?? '', email: c.email, phone: c.phone ?? '' } : BLANK); };
  const valid = v.name.trim().length >= 2 && (/^\S+@\S+\.\S+$/.test(v.email.trim()) || (!!emailOptional && !v.email.trim()));
  const submit = () => {
    const [name, role, email, phone] = [v.name.trim(), v.role.trim(), v.email.trim(), v.phone.trim()];
    if (editing === 'new') onAdd({ name, role: role || undefined, email: email || undefined, phone: phone || undefined });
    // An emptied role or phone number is removed.
    else if (editing) onUpdate(editing, { name, role, phone, ...(email ? { email } : {}) });
    setEditing(null);
  };

  const sort = useSort<ContactInfo>();
  return (
    <div className={embedded ? undefined : 'card'} style={embedded ? { display: 'grid', gap: 12, borderTop: '1px solid var(--line)', paddingTop: 12 } : { padding: 18, display: 'grid', gap: 12, marginBottom: 14 }} role="group" aria-label={`Contacts for ${title}`}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {embedded ? <h3 style={{ flex: 1, margin: 0 }}>Contacts</h3> : <h2 style={{ flex: 1 }}>Contacts for {title}</h2>}
        {canEdit && editing === null ? <button className="btn primary sm" onClick={() => open()}>Add contact</button> : null}
        {onClose ? <button className="btn sm" onClick={onClose}>Close</button> : null}
      </div>

      {note ? <p className="hint" style={{ margin: 0 }}>{note}</p> : null}

      {contacts.length ? (
        <div className="tablewrap">
          <table>
            <thead><tr>{sort.th('Name', (c) => c.name)}{sort.th('Role', (c) => c.role)}{sort.th('Email', (c) => c.email)}{sort.th('Phone', (c) => c.phone)}<th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {sort.rows(contacts).map((c) => (
                <tr key={c.id}>
                  <td style={{ fontWeight: 600 }}>{c.name} {c.main ? <span className="pill good">Main</span> : null}</td>
                  <td>{c.role ?? ''}</td><td>{c.email}</td><td className="small">{c.phone ?? ''}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {canEdit ? (
                      <>
                        {!c.main ? <button className="btn sm" disabled={busy} aria-label={`Make ${c.name} the main contact`} onClick={() => onUpdate(c.id, { main: true })}>Make main</button> : null}{' '}
                        <button className="btn sm" disabled={busy} aria-label={`Edit ${c.name}`} onClick={() => open(c)}>Edit</button>{' '}
                        <button className="btn sm" disabled={busy} aria-label={`Remove ${c.name}`} onClick={() => setRemoving(c)}>Remove</button>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted small" style={{ margin: 0 }}>
          No contact recorded for this {unit.toLowerCase()} yet.{fallback ? <> Messages go to the company&apos;s main contact, {fallback.name}{fallback.email ? ` (${fallback.email})` : ''}.</> : null}
        </p>
      )}

      {editing !== null ? (
        <div style={{ display: 'grid', gap: 10 }}>
          <div className="rg-two">
            <div className="field"><label htmlFor="vc-name">Name<Req /></label><input className="input" id="vc-name" aria-required="true" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
            <div className="field"><label htmlFor="vc-role">Role</label><input className="input" id="vc-role" placeholder="Master, Technical superintendent…" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })} /></div>
            <div className="field"><label htmlFor="vc-email">Email{emailOptional ? null : <Req />}</label><input className="input" id="vc-email" aria-required={!emailOptional} type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></div>
            <div className="field"><label htmlFor="vc-phone">Phone</label><input className="input" id="vc-phone" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" disabled={!valid || busy} onClick={submit}>{editing === 'new' ? 'Add contact' : 'Save contact'}</button>
            <button className="btn cancel" onClick={() => setEditing(null)}>Cancel</button>
            {!valid ? <span className="hint" style={{ alignSelf: 'center' }}>{emailOptional ? 'Enter a name to save. The email address may stay empty.' : 'Enter a name and an email address to save.'}</span> : null}
          </div>
        </div>
      ) : null}
      {removing ? (
        <ConfirmDialog title={`Remove ${removing.name}?`} confirm="Remove contact" danger onClose={() => setRemoving(null)} onConfirm={() => { onRemove(removing.id); setRemoving(null); }}>
          {removing.name} no longer gets emails about {title}, such as certificates and dates.{contacts.length === 1 && !emailOptional ? ' Without a contact of its own, messages go to the company’s main contact.' : ''}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
