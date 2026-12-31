/** @jsxImportSource react */
// Goes to the client: stays in English whatever language the console has.
'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { INLAND_LEVELS, type SchemeKey } from '@gaf/checklist-schema';
import type { Certificate } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { signatoryOf } from '@/lib/signatory';

/** The facts a certificate shows, gathered by the page from the certificate, the register and the completed surveys. */
export interface CertSheet {
  scheme: SchemeKey;
  cert: Certificate;
  /** Ship or terminal name; for an office certificate the company. */
  holder: string;
  owner: string;
  manager: string;
  /** IMO number (sea) or ENI (inland). */
  refLabel: string;
  ref: string;
  /** Office certificate: the company's address, and the ship types it is valid for. */
  address?: string;
  officeTypes?: string[];
  /** Sea ship certificate: the annual and intermediate surveys done since issue. */
  surveys?: { kind: 'annual1' | 'annual2' | 'intermediate'; date: string; place: string; surveyor: string }[];
}

/** Inland levels in Dutch, for the interim certificate, which Green Award issues in Dutch. */
const DUTCH_LEVEL: Record<string, string> = { Bronze: 'Brons', Silver: 'Zilver', Gold: 'Goud', Platinum: 'Platina' };
const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const OFFICE_TYPES = ['Oil tankers', 'Chemical tankers', 'Bulk carriers', 'Container carriers', 'LNG carriers', 'LPG carriers', 'Offshore supply ship', 'Ro-Ro cargo ship'];

/**
 * The certificate as Green Award issues it, in its new design: the background, logo band and "CERTIFICATE" banner are the
 * artwork of the document "Certificate specifications", and every text sits where that document puts it (A4; left margin
 * 30 mm, text width 140 mm; 9 pt on 14 pt; the holder 24 pt bold; labels and values 28 pt apart; seals of 35 mm).
 * Seagoing certificates always carry the silver seal; an inland one the seal of its level and of its Platinum labels.
 * Shown on screen as a preview and printed as the PDF.
 */
export function CertificateDoc({ sheet, preview }: { sheet: CertSheet; preview?: boolean }) {
  const { cert: c, scheme } = sheet;
  const { ops } = useOps();
  const signer = signatoryOf(scheme, ops);
  const sea = scheme === 'sea';
  const office = c.kind === 'Office';
  const interim = !!c.interim;
  const end = c.extendedTo ?? c.expires;

  const seals: [string, string][] = sea || office || interim ? [['silver', 'Green Award seal']] : [
    ...((INLAND_LEVELS as readonly string[]).includes(c.level) ? [[c.level.toLowerCase(), `${c.level} level`] as [string, string]] : []),
    ...(c.platinum ?? []).map((p) => [`platinum-${p.toLowerCase()}`, `Platinum label ${p}`] as [string, string]),
  ];

  const lines: [string, string][] = office ? [] : [
    ['Owned by', sheet.owner], ['Managed by', sheet.manager], [sheet.refLabel, sheet.ref], ['Certificate number', c.no], ...(sea ? [] : [['Level', c.level] as [string, string]]),
  ];
  const survey = (k: 'annual1' | 'annual2' | 'intermediate') => sheet.surveys?.find((s) => s.kind === k);
  const cols: [string, 'annual1' | 'annual2' | 'intermediate'][] = c.intermediate ? [['Intermediate survey', 'intermediate']] : [['Annual 1', 'annual1'], ['Annual 2', 'annual2'], ['Intermediate survey*', 'intermediate']];
  const kind = interim ? 'interim' : office ? 'office' : sea ? 'ship' : 'inland';

  return (
    <div className={`cert-page k-${kind}${preview ? ' cert-preview' : ''}`} aria-label={`Certificate ${c.no}`}>
      {/* eslint-disable @next/next/no-img-element -- the certificate's own artwork, printed with it */}
      <img className="cert-bg" src="/brand/certificate-background.svg" alt="Green Award certificate" />
      {interim ? <><p className="cert-interim">interim</p><p className="cert-lead at-issued">issued to</p></> : <p className="cert-lead">This is to certify that</p>}
      <h2 className={`cert-holder${sheet.holder.length > 26 ? ' long' : ''}`}>{sheet.holder}</h2>

      <div className="cert-main">
        {office ? (
          <dl className="cert-lines">
            <div><dt>Residing at</dt><dd>{(sheet.address || sheet.holder).split('\n').map((l, i) => <span key={i}>{l}</span>)}</dd></div>
            <div><dt>Certificate number</dt><dd>{c.no}</dd></div>
          </dl>
        ) : interim ? null : (
          <dl className="cert-lines">{lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        )}

        {interim ? (
          <div className="cert-text">
            <p>Bovengenoemd schip zal naar verwachting tenminste Green Award – niveau {DUTCH_LEVEL[c.expectedLevel ?? 'Silver'] ?? c.expectedLevel} bereiken, gebaseerd op de huidige editie van programma van eisen voor de binnenvaart.</p>
            <p>Dit op basis van de door de eigenaar verstrekte informatie en de verwachte bouwplannen, door het invullen van de daarvoor bestemde checklist.</p>
            <p>Dit certificaat is geldig in het kader van een incentive van <b>{c.incentive ?? 'RABO-Rotterdam'}</b> en kunnen verder geen rechten aan worden ontleend.</p>
          </div>
        ) : sea ? (
          <div className="cert-text">
            <p>has been assessed and is found to be in compliance with the Green Award requirements.</p>
            <p>Green Award certification demonstrates proactive implementation of industry best practice and internationally accepted (current and developing) legislation in safety in operations, quality management, ship arrangements and protection of the environment.</p>
            {office ? <p>A Green Award office certificate is issued under the regulations of the Green Award Foundation. These regulations can be found on www.greenaward.org.</p>
              : <p>A Green Award ship certificate is only valid subject to the Green Award Office certificate for the owner/manager remaining valid and is issued under the regulations of the Green Award Foundation.</p>}
            {office ? <p>This certificate is valid for the ship type(s) as listed below.</p> : null}
          </div>
        ) : (
          <div className="cert-text">
            <p>has been assessed and is found to be in compliance with the Green Award requirements for inland shipping. Green Award certification demonstrates proactive implementation of measures to protect the environment.</p>
            <p>A Green Award {office ? 'office' : 'ship'} certificate is issued under the regulations of the Green Award Foundation.</p>
          </div>
        )}

        {office ? (
          <div className="cert-types"><span>Ship type(s)</span>
            <ul>{OFFICE_TYPES.map((t) => <li key={t}><i className={sheet.officeTypes?.includes(t) ? 'on' : ''} />{t}</li>)}</ul>
          </div>
        ) : null}
      </div>

      <div className="cert-sign">
        {interim
          ? <div className="cert-dates">Rotterdam, {new Date(`${c.issued}T00:00:00Z`).toLocaleDateString('nl-NL', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</div>
          : <div className="cert-dates"><div>Issue date: <b>{dmy(c.issued)}</b></div><div>Expiry date: <b>{dmy(end)}</b></div></div>}
        <div className="cert-signer">
          {signer.image ? <img className="cert-signature" src={signer.image} alt={`Signature of ${signer.name}`} /> : null}
          <b>Green Award Foundation</b><b>{signer.name}</b><b>Executive Director</b>
        </div>
      </div>

      {sea && !office && !interim ? (
        <div className="cert-surveys">
          <table>
            <thead><tr><th />{cols.map(([l]) => <th key={l}>{l}</th>)}</tr></thead>
            <tbody>
              {([['Date', 'date'], ['Place', 'place'], ['Surveyor', 'surveyor']] as const).map(([l, f]) => (
                <tr key={l}><th>{l}</th>{cols.map(([n, k]) => { const s = survey(k); return <td key={n}><span>{s ? (f === 'date' ? dmy(s.date) : s[f]) : ''}</span></td>; })}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {sea && !office && !interim ? (
        <p className="cert-foot">Certification is subject to verification during supplementary Green Award survey(s) as above. For the Green Award regulations see www.greenaward.org.{c.intermediate ? null : <><br />*After the initial certification period of three years, the Bureau may agree to carry out one intermediate survey instead of two annual surveys.</>}</p>
      ) : null}
      {interim ? <p className="cert-foot">Na de eindcontrole aan boord door een Green Award inspecteur wordt het definitieve Green Award certificaat afgegeven.</p> : null}
      <div className="cert-seals">{seals.map(([file, alt]) => <img key={file} src={`/brand/seal-${file}.svg`} alt={alt} />)}</div>
      {/* eslint-enable @next/next/no-img-element */}
    </div>
  );
}

/**
 * Saves a certificate as PDF through the browser's print dialog ("Save as PDF"): the certificate on its own A4 page.
 * Used when there is no API to render the PDF (sample data); with the API, the same document is also available as a download.
 */
export function useCertPrint() {
  const [sheet, setSheet] = useState<CertSheet | null>(null);
  useEffect(() => {
    if (!sheet) return;
    const done = () => setSheet(null);
    window.addEventListener('afterprint', done);
    const t = window.setTimeout(() => window.print(), 400);
    return () => { window.removeEventListener('afterprint', done); window.clearTimeout(t); };
  }, [sheet]);
  return {
    print: setSheet,
    node: (): ReactNode => (sheet && typeof document !== 'undefined' ? createPortal(<div id="print-root" className="cert-print"><CertificateDoc sheet={sheet} /></div>, document.body) : null),
  };
}
