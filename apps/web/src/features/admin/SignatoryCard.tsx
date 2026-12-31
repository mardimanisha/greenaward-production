'use client';

import { useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { FieldTip, InfoTip } from '@/components/InfoTip';
import { LocalOnly } from '@/components/LocalOnly';
import { fmtDate, realToday } from '@/lib/format';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { signatoryOf, signatureImage } from '@/lib/signatory';

/**
 * The Executive Director's name and signature, printed on seagoing and inland certificates and on the ship waste report.
 * The picture stays in this browser: it is not part of the public website, where anyone could copy it.
 */
export function SignatoryCard({ scheme }: { scheme: SchemeKey }) {
  const { user, toast } = useWorkspace(scheme);
  const { ops, save } = useOps();
  const now = ops.signatory;
  const [typed, setTyped] = useState<string | null>(null);
  const name = typed ?? now?.name ?? '';
  const put = (patch: { name?: string; image?: string }, text: string) => {
    const ok = save((o) => ({ ...o, signatory: { name: o.signatory?.name ?? '', image: o.signatory?.image, ...patch, by: user.name, on: realToday() } }));
    toast(ok ? text : 'This browser has no room left to keep the signature.', ok ? undefined : 'error');
  };
  const pick = async (file?: File) => {
    if (!file) return;
    try { put({ image: await signatureImage(file) }, 'Signature saved. It is on the certificates and the ship waste report from now on.'); }
    catch (e) { toast(e instanceof Error ? e.message : 'The picture could not be read.', 'error'); }
  };
  return (
    <section className="card" id="signatory" aria-label="Signature on certificates" style={{ marginTop: 16, padding: 16 }}>
      <h2 style={{ marginTop: 0 }} className="ph-title">Signature on certificates <InfoTip label="About the signature">The Executive Director&apos;s name and signature go on the seagoing and inland certificates and on the ship waste report. Use a scan or photo of the signature in blue ink on white paper (PNG or JPG): the paper is removed and the ink keeps its colour.<LocalOnly /></InfoTip></h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, alignItems: 'start' }}>
        <div className="field"><label htmlFor="sg-name">Name of the Executive Director</label>
          <input className="input" id="sg-name" value={name} placeholder={signatoryOf(scheme, { ...ops, signatory: undefined }).name} onChange={(e) => setTyped(e.target.value)} />
          <FieldTip>{now?.name ? 'Used on every certificate.' : `Not entered yet: ${signatoryOf('sea', ops).name} is on seagoing certificates and ${signatoryOf('inland', ops).name} on inland ones, as on the example certificates.`}</FieldTip>
          <div><button className="btn sm" disabled={name.trim() === (now?.name ?? '')} onClick={() => { put({ name: name.trim() }, 'Name saved.'); setTyped(null); }}>Save name</button></div>
        </div>
        <div className="field"><label htmlFor="sg-file">Signature</label>
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture kept in this browser */}
          {now?.image ? <div style={{ background: '#fff', border: '1px solid var(--line)', borderRadius: 6, padding: 8, justifySelf: 'start' }}><img src={now.image} alt="Signature" style={{ display: 'block', maxWidth: 240, maxHeight: 90 }} /></div> : <span className="small">No signature added yet: certificates have an empty line to sign on.</span>}
          <input id="sg-file" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
          {now?.image ? <div><button className="btn sm ghost" onClick={() => put({ image: undefined }, 'Signature removed.')}>Remove signature</button></div> : null}
        </div>
      </div>
      {now ? <p className="small muted" style={{ marginBottom: 0 }}>Last changed {fmtDate(now.on)} by {now.by}.</p> : null}
    </section>
  );
}
