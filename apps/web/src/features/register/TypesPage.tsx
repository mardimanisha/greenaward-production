'use client';

import { useState } from 'react';
import type { Scope, SchemeKey } from '@gaf/checklist-schema';
import { PageHead } from '@/components/PageHead';
import { UnsavedNotice } from '@/components/UnsavedNotice';
import { useWorkspace } from '@/lib/platform';
import { inMatrix } from '@/lib/assignments';
import { can } from '@/lib/access';
import { PlacesCard } from './PlacesCard';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'type';

export function TypesPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, update, toast, remote } = useWorkspace(scheme);
  const sea = scheme === 'sea';
  const admin = can(user, 'checklists.manage');
  const covered = (id: string) => S.auditTypes.filter((a) => sd.assignments[`${id}|${a.id}`]).length;
  const [shipName, setShipName] = useState('');
  const [shipNote, setShipNote] = useState('');
  const [atName, setAtName] = useState('');
  const [atScope, setAtScope] = useState<Scope>('ship');
  const [atWhere, setAtWhere] = useState('');
  const [atWhen, setAtWhen] = useState('');
  /** The message and the form it belongs to, so it shows at the field. */
  const [error, setErrorAt] = useState<{ form: 'unit' | 'audit'; text: string } | null>(null);
  const setError = (text: string, form: 'unit' | 'audit' = 'unit') => setErrorAt(text ? { form, text } : null);
  const errorOf = (form: 'unit' | 'audit') => (error?.form === form ? <span className="pill bad" role="alert" id={`${form}-error`} style={{ justifySelf: 'start' }}>{error.text}</span> : null);
  const unique = (id: string, taken: string[]) => { let n = id, i = 2; while (taken.includes(n)) n = `${id}-${i++}`; return n; };

  const addShipType = () => {
    const name = shipName.trim();
    if (!name) return setError(`Give the ${S.unit.toLowerCase()} type a name.`);
    if (S.shipTypes.some((t) => t.name.toLowerCase() === name.toLowerCase())) return setError(`${name} already exists.`);
    const id = unique(slug(name), S.shipTypes.map((t) => t.id));
    update((d) => ({ ...d, shipTypes: [...S.shipTypes, { id, name, note: shipNote.trim() || undefined }] }));
    setShipName(''); setShipNote(''); setError('');
    toast(`Added ${name}${remote ? ', until you reload the page' : ''}. Assign a checklist to it in the assignment matrix before planning ${S.audits.toLowerCase()}.`);
  };
  const removeShipType = (id: string, name: string) => {
    const onRegister = S.vessels.filter((v) => v.type === id).length;
    if (onRegister) return toast(`${name} is used by ${onRegister} ${onRegister === 1 ? S.unit.toLowerCase() : S.units.toLowerCase()} on the register. Move them to another type first.`, 'error');
    if (S.auditTypes.some((a) => inMatrix(sd, `${id}|${a.id}`))) return toast(`${name} has checklists assigned in the assignment matrix. Remove those checklists there first.`, 'error');
    update((d) => ({ ...d, shipTypes: S.shipTypes.filter((t) => t.id !== id), assignments: Object.fromEntries(Object.entries(d.assignments).filter(([k]) => !k.startsWith(`${id}|`))) }));
    toast(`Removed ${name}${remote ? ', until you reload the page' : ''}.`);
  };
  const addAuditType = () => {
    const name = atName.trim();
    if (!name) return setError(`Give the ${S.audit.toLowerCase()} type a name.`, 'audit');
    if (S.auditTypes.some((t) => t.name.toLowerCase() === name.toLowerCase())) return setError(`${name} already exists.`, 'audit');
    const id = unique(slug(name), S.auditTypes.map((t) => t.id));
    update((d) => ({ ...d, auditTypes: [...S.auditTypes, { id, name, scope: sea ? atScope : 'ship', where: atWhere.trim() || (sea ? 'On board' : 'On board or site'), when: atWhen.trim() || 'As agreed' }] }));
    setAtName(''); setAtWhere(''); setAtWhen(''); setError('');
    toast(`Added ${name}${remote ? ', until you reload the page' : ''}. Assign a checklist to it in the assignment matrix.`);
  };
  const removeAuditType = (id: string, name: string) => {
    const planned = sd.audits.filter((a) => a.auditType === id).length;
    if (planned) return toast(`${name} is used by ${planned} ${planned === 1 ? S.audit.toLowerCase() : S.audits.toLowerCase()}. It can only be removed when none use it.`, 'error');
    if (S.shipTypes.some((t) => inMatrix(sd, `${t.id}|${id}`))) return toast(`${name} has checklists assigned in the assignment matrix. Remove those checklists there first.`, 'error');
    update((d) => ({ ...d, auditTypes: S.auditTypes.filter((t) => t.id !== id), assignments: Object.fromEntries(Object.entries(d.assignments).filter(([k]) => !k.endsWith(`|${id}`))) }));
    toast(`Removed ${name}${remote ? ', until you reload the page' : ''}.`);
  };

  return (
    <>
      <PageHead icon="info" title={sea ? 'Ship and audit types' : 'Vessel and inspection types'}
        sub={sea ? 'Seagoing ship types eligible for Green Award, and the audit types a ship goes through.' : 'Inland vessel types and sites eligible for Green Award, and the inspection types.'} />
      {admin && remote ? <UnsavedNotice title="Changes on this page are not saved yet.">Types you add or remove here are gone after you reload the page, and colleagues do not see them.</UnsavedNotice> : null}
      <div className="grid2">
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <div className="tablewrap">
            <table>
              <thead><tr><th>{S.unit} type</th><th>{S.units} on register</th><th>Checklist</th>{admin ? <th><span className="sr-only">Actions</span></th> : null}</tr></thead>
              <tbody>
                {S.shipTypes.map((t) => (
                  <tr key={t.id}>
                    <td><div style={{ fontWeight: 600 }}>{t.name}</div>{t.note ? <div className="small muted">{t.note}</div> : null}</td>
                    <td className="num">{S.vessels.filter((v) => v.type === t.id).length}</td>
                    <td>{covered(t.id) ? <span className="pill good">{covered(t.id)} of {S.auditTypes.length} types</span> : <span className="pill warn">Not assigned yet</span>}</td>
                    {admin ? <td><button className="btn sm ghost" aria-label={`Remove ${t.name}`} onClick={() => removeShipType(t.id, t.name)}>Remove</button></td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {admin ? (
            <form className="card" style={{ padding: 14, display: 'grid', gap: 10 }} onSubmit={(e) => { e.preventDefault(); addShipType(); }} aria-label={`Add ${S.unit.toLowerCase()} type`}>
              <h3>Add a {S.unit.toLowerCase()} type</h3>
              <div className="field"><label htmlFor="st-name">Name</label><input className="input" id="st-name" aria-invalid={error?.form === 'unit'} aria-describedby={error?.form === 'unit' ? 'unit-error' : undefined} value={shipName} onChange={(e) => setShipName(e.target.value)} placeholder={sea ? 'e.g. Passenger ship' : 'e.g. Push boat'} />{errorOf('unit')}</div>
              <div className="field"><label htmlFor="st-note">Note (optional)</label><input className="input" id="st-note" value={shipNote} onChange={(e) => setShipNote(e.target.value)} /></div>
              <div><button type="submit" className="btn primary">Add {S.unit.toLowerCase()} type</button></div>
            </form>
          ) : null}
        </div>
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          {S.auditTypes.map((a) => (
            <div key={a.id} className="card" style={{ padding: '14px 16px', display: 'grid', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                <h3>{a.name}</h3>
                <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                  <span className="tag">{a.scope === 'office' ? 'Office' : sea ? 'On board' : 'On board or site'}</span>
                  {admin ? <button className="btn sm ghost" aria-label={`Remove ${a.name}`} onClick={() => removeAuditType(a.id, a.name)}>Remove</button> : null}
                </span>
              </div>
              <p className="small muted">{a.where}. {a.when}.</p>
            </div>
          ))}
          {admin ? (
            <form className="card" style={{ padding: 14, display: 'grid', gap: 10 }} onSubmit={(e) => { e.preventDefault(); addAuditType(); }} aria-label={`Add ${S.audit.toLowerCase()} type`}>
              <h3>Add an {S.audit.toLowerCase()} type</h3>
              <div className="field"><label htmlFor="at-name">Name</label><input className="input" id="at-name" aria-invalid={error?.form === 'audit'} aria-describedby={error?.form === 'audit' ? 'audit-error' : undefined} value={atName} onChange={(e) => setAtName(e.target.value)} placeholder={sea ? 'e.g. Interim ship survey' : 'e.g. Follow-up inspection'} />{errorOf('audit')}</div>
              {sea ? <div className="field"><label>Kind</label><div className="seg">{S.scopes.map((s) => <button type="button" key={s.id} className={atScope === s.id ? 'on' : ''} onClick={() => setAtScope(s.id)}>{s.name}</button>)}</div></div> : null}
              <div className="field"><label htmlFor="at-where">Where</label><input className="input" id="at-where" value={atWhere} onChange={(e) => setAtWhere(e.target.value)} placeholder="On board" /></div>
              <div className="field"><label htmlFor="at-when">When</label><input className="input" id="at-when" value={atWhen} onChange={(e) => setAtWhen(e.target.value)} placeholder="e.g. Every 3 years" /></div>
              <div><button type="submit" className="btn primary">Add {S.audit.toLowerCase()} type</button></div>
            </form>
          ) : null}
        </div>
      </div>
      {admin ? <div style={{ marginTop: 16 }}><PlacesCard remote={remote} toast={toast} /></div> : null}
    </>
  );
}
