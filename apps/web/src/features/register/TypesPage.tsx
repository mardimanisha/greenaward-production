'use client';

import { Req } from '@/components/Req';
import Link from 'next/link';
import { useState } from 'react';
import type { Scope, SchemeKey } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Icon } from '@/components/Icon';
import { Modal } from '@/components/Modal';
import { PageHead } from '@/components/PageHead';
import { RowMenu } from '@/components/RowMenu';
import { UnsavedNotice } from '@/components/UnsavedNotice';
import { useWorkspace } from '@/lib/platform';
import { inMatrix } from '@/lib/assignments';
import { can } from '@/lib/access';
import { routes } from '@/lib/routes';
import { InfoTip } from '@/components/InfoTip';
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
  /** Which "Add" dialog is open. */
  const [adding, setAdding] = useState<'unit' | 'audit' | null>(null);
  /** A type waiting for a yes before it is removed. */
  const [removing, setRemoving] = useState<{ kind: 'unit' | 'audit'; id: string; name: string } | null>(null);
  /** The message and the form it belongs to, so it shows at the field. */
  const [error, setErrorAt] = useState<{ form: 'unit' | 'audit'; text: string } | null>(null);
  const setError = (text: string, form: 'unit' | 'audit' = 'unit') => setErrorAt(text ? { form, text } : null);
  const errorOf = (form: 'unit' | 'audit') => (error?.form === form ? <span className="pill bad" role="alert" id={`${form}-error`} style={{ justifySelf: 'start' }}>{error.text}</span> : null);
  const unique = (id: string, taken: string[]) => { let n = id, i = 2; while (taken.includes(n)) n = `${id}-${i++}`; return n; };
  const close = () => { setAdding(null); setError(''); };

  /** Why a type cannot be removed now, or undefined when it can. */
  const shipTypeInUse = (id: string) => {
    const onRegister = S.vessels.filter((v) => v.type === id).length;
    if (onRegister) return `Used by ${onRegister} ${onRegister === 1 ? S.unit.toLowerCase() : S.units.toLowerCase()} on the register`;
    if (S.auditTypes.some((a) => inMatrix(sd, `${id}|${a.id}`))) return 'Has checklists in the assignment matrix';
    return undefined;
  };
  const auditTypeInUse = (id: string) => {
    const planned = sd.audits.filter((a) => a.auditType === id).length;
    if (planned) return `Used by ${planned} ${planned === 1 ? S.audit.toLowerCase() : S.audits.toLowerCase()}`;
    if (S.shipTypes.some((t) => inMatrix(sd, `${t.id}|${id}`))) return 'Has checklists in the assignment matrix';
    return undefined;
  };

  const addShipType = () => {
    const name = shipName.trim();
    if (!name) return setError(`Give the ${S.unit.toLowerCase()} type a name.`);
    if (S.shipTypes.some((t) => t.name.toLowerCase() === name.toLowerCase())) return setError(`${name} already exists.`);
    const id = unique(slug(name), S.shipTypes.map((t) => t.id));
    update((d) => ({ ...d, shipTypes: [...S.shipTypes, { id, name, note: shipNote.trim() || undefined }] }));
    setShipName(''); setShipNote(''); close();
    toast(`Added ${name}${remote ? ', until you reload the page' : ''}. Assign a checklist to it in the assignment matrix before planning ${S.audits.toLowerCase()}.`);
  };
  const removeShipType = (id: string, name: string) => {
    const used = shipTypeInUse(id);
    if (used) return toast(`${name}: ${used.toLowerCase()}. Move them or remove those checklists first.`, 'error');
    update((d) => ({ ...d, shipTypes: S.shipTypes.filter((t) => t.id !== id), assignments: Object.fromEntries(Object.entries(d.assignments).filter(([k]) => !k.startsWith(`${id}|`))) }));
    toast(`Removed ${name}${remote ? ', until you reload the page' : ''}.`);
  };
  const addAuditType = () => {
    const name = atName.trim();
    if (!name) return setError(`Give the ${S.audit.toLowerCase()} type a name.`, 'audit');
    if (S.auditTypes.some((t) => t.name.toLowerCase() === name.toLowerCase())) return setError(`${name} already exists.`, 'audit');
    const id = unique(slug(name), S.auditTypes.map((t) => t.id));
    update((d) => ({ ...d, auditTypes: [...S.auditTypes, { id, name, scope: sea ? atScope : 'ship', where: atWhere.trim() || (sea ? 'On board' : 'On board or site'), when: atWhen.trim() || 'As agreed' }] }));
    setAtName(''); setAtWhere(''); setAtWhen(''); close();
    toast(`Added ${name}${remote ? ', until you reload the page' : ''}. Assign a checklist to it in the assignment matrix.`);
  };
  const removeAuditType = (id: string, name: string) => {
    const used = auditTypeInUse(id);
    if (used) return toast(`${name}: ${used.toLowerCase()}. It can only be removed when nothing uses it.`, 'error');
    update((d) => ({ ...d, auditTypes: S.auditTypes.filter((t) => t.id !== id), assignments: Object.fromEntries(Object.entries(d.assignments).filter(([k]) => !k.endsWith(`|${id}`))) }));
    toast(`Removed ${name}${remote ? ', until you reload the page' : ''}.`);
  };

  const sort = useSort<(typeof S.shipTypes)[number]>();
  return (
    <>
      <PageHead icon="info" title={sea ? 'Ship and audit types' : 'Vessel and inspection types'}
        sub={`${sea ? 'Seagoing ship types eligible for Green Award, and the audit types a ship goes through.' : 'Inland vessel types and sites eligible for Green Award, and the inspection types.'} A type can only be removed while no ${S.units.toLowerCase()}, ${S.audits.toLowerCase()} or checklists use it.`} />
      {admin && remote ? <UnsavedNotice title="Changes on this page are not saved yet.">Types you add or remove here are gone after you reload the page, and colleagues do not see them.</UnsavedNotice> : null}
      <div className="grid2">
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
          <div className="ux-typehead">
            <h2>{S.shipTypes.length} {S.unit.toLowerCase()} types</h2>
            {admin ? <button className="btn" onClick={() => { setError(''); setAdding('unit'); }}><Icon n="plus" s={16} />Add {S.unit.toLowerCase()} type</button> : null}
          </div>
          <div className="tablewrap rl">
            <table>
              <thead><tr>{sort.th(`${S.unit} type`, (t) => t.name)}{sort.th(`${S.units} on register`, (t) => S.vessels.filter((v) => v.type === t.id).length)}{sort.th('Checklist', (t) => covered(t.id))}{admin ? <th><span className="sr-only">Actions</span></th> : null}</tr></thead>
              <tbody>
                {sort.rows(S.shipTypes).map((t) => {
                  const n = covered(t.id), all = S.auditTypes.length, used = shipTypeInUse(t.id);
                  return (
                    <tr key={t.id}>
                      <td data-label={`${S.unit} type`}><div style={{ fontWeight: 600 }}>{t.name}</div>{t.note ? <div className="small muted">{t.note}</div> : null}</td>
                      <td data-label={`${S.units} on register`} className="num">{S.vessels.filter((v) => v.type === t.id).length}</td>
                      <td data-label="Checklist" className="nowrap">{n === all && all ? <span className="pill good">{n} of {all} types</span>
                        : <><span className="ux-warn">{n} of {all}</span>{admin ? <> <Link className="assign" href={routes.matrix(scheme)} aria-label={`Assign checklists to ${t.name} in the assignment matrix`}>Assign</Link></> : null}</>}</td>
                      {admin ? <td data-label="" className="actions"><RowMenu label={`More actions for ${t.name}`} items={[
                        { label: `Remove ${t.name}…`, danger: true, disabled: !!used, reason: used, onSelect: () => setRemoving({ kind: 'unit', id: t.id, name: t.name }) },
                      ]} /></td> : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
          <div className="ux-typehead">
            <h2>{S.auditTypes.length} {S.audit.toLowerCase()} types</h2>
            {admin ? <button className="btn" onClick={() => { setError(''); setAdding('audit'); }}><Icon n="plus" s={16} />Add {S.audit.toLowerCase()} type</button> : null}
          </div>
          {S.auditTypes.map((a) => {
            const used = auditTypeInUse(a.id);
            return (
              <div key={a.id} className="card" style={{ padding: '14px 16px', display: 'grid', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                  <h3 className="ph-title">{a.name} <InfoTip label={`About ${a.name}`}>{a.where}. {a.when}.</InfoTip></h3>
                  <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                    <span className="tag">{a.scope === 'office' ? 'Office' : sea ? 'On board' : 'On board or site'}</span>
                    {admin ? <RowMenu label={`More actions for ${a.name}`} items={[
                      { label: `Remove ${a.name}…`, danger: true, disabled: !!used, reason: used, onSelect: () => setRemoving({ kind: 'audit', id: a.id, name: a.name }) },
                    ]} /> : null}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {admin ? <div style={{ marginTop: 16 }}><PlacesCard toast={toast} /></div> : null}

      {adding === 'unit' ? (
        <Modal title={`Add a ${S.unit.toLowerCase()} type`} onClose={close}>
          <form style={{ display: 'grid', gap: 10 }} onSubmit={(e) => { e.preventDefault(); addShipType(); }} aria-label={`Add ${S.unit.toLowerCase()} type`}>
            <div className="field"><label htmlFor="st-name">Name<Req /></label><input className="input" id="st-name" aria-required="true" autoFocus aria-invalid={error?.form === 'unit'} aria-describedby={error?.form === 'unit' ? 'unit-error' : undefined} value={shipName} onChange={(e) => setShipName(e.target.value)} placeholder={sea ? 'e.g. Passenger ship' : 'e.g. Push boat'} />{errorOf('unit')}</div>
            <div className="field"><label htmlFor="st-note">Note (optional)</label><input className="input" id="st-note" value={shipNote} onChange={(e) => setShipNote(e.target.value)} placeholder="e.g. Listed under Bulk carriers on greenaward.org" /></div>
            <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="btn primary">Add {S.unit.toLowerCase()} type</button><button type="button" className="btn cancel" onClick={close}>Cancel</button></div>
          </form>
        </Modal>
      ) : null}
      {adding === 'audit' ? (
        <Modal title={`Add an ${S.audit.toLowerCase()} type`} onClose={close}>
          <form style={{ display: 'grid', gap: 10 }} onSubmit={(e) => { e.preventDefault(); addAuditType(); }} aria-label={`Add ${S.audit.toLowerCase()} type`}>
            <div className="field"><label htmlFor="at-name">Name<Req /></label><input className="input" id="at-name" aria-required="true" autoFocus aria-invalid={error?.form === 'audit'} aria-describedby={error?.form === 'audit' ? 'audit-error' : undefined} value={atName} onChange={(e) => setAtName(e.target.value)} placeholder={sea ? 'e.g. Interim ship survey' : 'e.g. Follow-up inspection'} />{errorOf('audit')}</div>
            {sea ? <div className="field"><label>Kind</label><div className="seg">{S.scopes.map((s) => <button type="button" key={s.id} className={atScope === s.id ? 'on' : ''} aria-pressed={atScope === s.id} onClick={() => setAtScope(s.id)}>{s.name}</button>)}</div></div> : null}
            <div className="field"><label htmlFor="at-where">Where</label><input className="input" id="at-where" value={atWhere} onChange={(e) => setAtWhere(e.target.value)} placeholder="On board" /></div>
            <div className="field"><label htmlFor="at-when">When</label><input className="input" id="at-when" value={atWhen} onChange={(e) => setAtWhen(e.target.value)} placeholder="e.g. Every 3 years" /></div>
            <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="btn primary">Add {S.audit.toLowerCase()} type</button><button type="button" className="btn cancel" onClick={close}>Cancel</button></div>
          </form>
        </Modal>
      ) : null}
      {removing ? (
        <ConfirmDialog title={`Remove ${removing.name}?`} confirm="Remove" danger onClose={() => setRemoving(null)}
          onConfirm={() => (removing.kind === 'unit' ? removeShipType(removing.id, removing.name) : removeAuditType(removing.id, removing.name))}>
          {removing.name} is no longer offered when registering {S.units.toLowerCase()} or planning {S.audits.toLowerCase()}.{remote ? ' The change lasts until you reload the page.' : ''}
        </ConfirmDialog>
      ) : null}
    </>
  );
}
