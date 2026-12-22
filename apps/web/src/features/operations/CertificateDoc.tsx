'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { INLAND_LEVELS, type SchemeKey } from '@gaf/checklist-schema';
import type { Certificate } from '@/lib/operations';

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
const SIGNER: Record<SchemeKey, string> = { sea: 'J.A.A.J. Fransen / Executive Director', inland: 'S. Sachdeva / Executive Director' };
const OFFICE_TYPES = ['Oil tankers', 'Chemical tankers', 'Bulk carriers', 'Container carriers', 'LNG carriers', 'LPG carriers', 'Offshore supply ship', 'Ro-Ro cargo ship'];

/**
 * The certificate as Green Award issues it, after the example certificates (seagoing ship and office, inland, inland interim):
 * A4 portrait, the "Certificate" banner, the holder, owner and manager, the statement of compliance, issue and expiry dates,
 * and for a seagoing ship the table of annual / intermediate surveys. Shown on screen as a preview and printed as the PDF.
 */
export function CertificateDoc({ sheet, preview }: { sheet: CertSheet; preview?: boolean }) {
  const { cert: c, scheme } = sheet;
  const sea = scheme === 'sea';
  const office = c.kind === 'Office';
  const interim = !!c.interim;
  const end = c.extendedTo ?? c.expires;

  /* Inland: the medal of the level in its own colour, and a seal for each Platinum label (Green Award's certificate design). */
  const seals: [string, string][] = sea || office || interim ? [] : [
    ...((INLAND_LEVELS as readonly string[]).includes(c.level) ? [[c.level.toLowerCase(), `${c.level} level`] as [string, string]] : []),
    ...(c.platinum ?? []).map((p) => [`platinum-${p.toLowerCase()}`, `Platinum label ${p}`] as [string, string]),
  ];

  const lines: [string, string][] = office ? [] : [
    ['Owned by', sheet.owner], ['Managed by', sheet.manager], [sheet.refLabel, sheet.ref], ['Certificate number', c.no], ...(sea ? [] : [['Level', c.level] as [string, string]]),
  ];
  const survey = (k: 'annual1' | 'annual2' | 'intermediate') => sheet.surveys?.find((s) => s.kind === k);
  const cols: [string, 'annual1' | 'annual2' | 'intermediate'][] = c.intermediate ? [['Intermediate survey', 'intermediate']] : [['Annual 1', 'annual1'], ['Annual 2', 'annual2'], ['Intermediate survey*', 'intermediate']];

  return (
    <div className={`cert-page${preview ? ' cert-preview' : ''}`} aria-label={`Certificate ${c.no}`}>
      <div className="cert-banner" aria-hidden="true">Certificate</div>
      {/* eslint-disable-next-line @next/next/no-img-element -- logo and stamp cut from the real certificate */}
      <img className="cert-tab" src="/brand/certificate-logo.png" alt="Green Award" />
      <div className="cert-body">
        {interim ? <div className="cert-interim">interim</div> : <p className="cert-lead">This is to certify that</p>}
        {interim ? <p className="cert-lead plain">issued to</p> : null}
        <h2 className={`cert-holder${interim ? ' plain' : ''}`}>{sheet.holder}</h2>

        {office ? (
          <dl className="cert-lines">
            <div><dt>Residing at</dt><dd>{sheet.address ? sheet.address.split('\n').map((l, i) => <span key={i}>{l}</span>) : <span>{sheet.holder}</span>}</dd></div>
            <div><dt>Certificate number</dt><dd>{c.no}</dd></div>
          </dl>
        ) : interim ? null : (
          <dl className="cert-lines">{lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        )}

        {interim ? (
          <div className="cert-text plain">
            <p>Bovengenoemd schip zal naar verwachting tenminste Green Award – niveau {DUTCH_LEVEL[c.expectedLevel ?? 'Silver'] ?? c.expectedLevel} bereiken, gebaseerd op de huidige editie van programma van eisen voor de binnenvaart.</p>
            <p>Dit op basis van de door de eigenaar verstrekte informatie en de verwachte bouwplannen, door het invullen van de daarvoor bestemde checklist.</p>
            <p>Dit certificaat is geldig in het kader van een incentive van <b>{c.incentive ?? 'RABO-Rotterdam'}</b> en kunnen verder geen rechten aan worden ontleend.</p>
          </div>
        ) : (
          <div className="cert-text">
            <p>has been assessed and is found to be in compliance with the Green Award requirements{sea ? '' : ' for inland shipping'}.</p>
            {sea ? <p>Green Award certification demonstrates proactive implementation of industry best practice and internationally accepted (current and developing) legislation in safety in operations, quality management, ship arrangements and protection of the environment.</p>
              : <p>Green Award certification demonstrates proactive implementation of measures to protect the environment.</p>}
            {office ? <p>A Green Award office certificate is issued under the regulations of the Green Award Foundation. These regulations can be found on www.greenaward.org.</p>
              : sea ? <p>A Green Award ship certificate is only valid subject to the Green Award Office certificate for the owner/manager remaining valid and is issued under the regulations of the Green Award Foundation.</p>
                : <p>A Green Award ship certificate is issued under the regulations of the Green Award Foundation.</p>}
            {office ? <p>This certificate is valid for the ship type(s) as listed below.</p> : null}
          </div>
        )}

        {office ? (
          <div className="cert-types"><span>Ship type(s)</span>
            <ul>{OFFICE_TYPES.map((t) => <li key={t}><i className={sheet.officeTypes?.includes(t) ? 'on' : ''} />{t}</li>)}</ul>
          </div>
        ) : null}

        <div className="cert-sign">
          {interim ? (
            <div className="plain right"><div>Rotterdam, {new Date(`${c.issued}T00:00:00Z`).toLocaleDateString('nl-NL', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</div><div>GREEN AWARD FOUNDATION</div><div className="gap">{SIGNER[scheme].replace(' / ', '\n').split('\n').map((l) => <div key={l}>{l}</div>)}</div></div>
          ) : (
            <>
              <dl className="cert-dates"><div><dt>Issue date</dt><dd>{dmy(c.issued)}</dd></div><div><dt>Expiry date</dt><dd>{dmy(end)}</dd></div></dl>
              <div className="right"><div>Green Award Foundation</div><div>{SIGNER[scheme]}</div></div>
            </>
          )}
        </div>

        {sea && !office && !interim ? (
          <div className="cert-surveys">
            <table>
              <thead><tr><th />{cols.map(([l]) => <th key={l}>{l}</th>)}</tr></thead>
              <tbody>
                {([['Date', 'date'], ['Place', 'place'], ['Surveyor', 'surveyor']] as const).map(([l, f]) => (
                  <tr key={l}><th>{l}</th>{cols.map(([n, k]) => { const s = survey(k); return <td key={n}>{s ? (f === 'date' ? dmy(s.date) : s[f]) : ''}</td>; })}</tr>
                ))}
              </tbody>
            </table>
            <p>Certification is subject to verification during supplementary Green Award survey(s) as above. For the Green Award regulations see www.greenaward.org.{c.intermediate ? '' : ' *After the initial certification period of three years, the Bureau may agree to carry out one intermediate survey instead of two annual surveys.'}</p>
          </div>
        ) : null}
        {interim ? <p className="cert-foot plain">Na de eindcontrole aan boord door een Green Award inspecteur wordt het definitieve Green Award certificaat afgegeven.</p> : null}
      </div>
      {/* eslint-disable @next/next/no-img-element -- static brand images, printed with the certificate */}
      {seals.length
        ? <div className="cert-seals">{seals.map(([file, alt]) => <img key={file} src={`/brand/seal-${file}.svg`} alt={alt} />)}</div>
        : <img className="cert-seal" src="/brand/certificate-seal.png" alt="" aria-hidden="true" />}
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
    const t = window.setTimeout(() => window.print(), 150);
    return () => { window.removeEventListener('afterprint', done); window.clearTimeout(t); };
  }, [sheet]);
  return {
    print: setSheet,
    node: (): ReactNode => (sheet && typeof document !== 'undefined' ? createPortal(<div id="print-root" className="cert-print"><CertificateDoc sheet={sheet} /></div>, document.body) : null),
  };
}
