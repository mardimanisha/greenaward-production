/** @jsxImportSource react */
// Goes to the client: stays in English whatever language the console has.
'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { WasteCriterion, WasteRecord } from '@gaf/checklist-schema';
import { useOps } from '@/lib/ops-store';
import { signatoryOf } from '@/lib/signatory';

interface Sheet { ship: WasteRecord; criteria: WasteCriterion[] }
const dmy = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');

/** The verification report after Green Award's template, for the role preview. With the API the server makes the PDF. */
function WasteReport({ ship, criteria }: Sheet) {
  const { ops } = useOps();
  const signer = signatoryOf('waste', ops);
  return (
    <div className="ww-report">
      {/* eslint-disable-next-line @next/next/no-img-element -- printed page */}
      <img src="/brand/certificate-logo.png" alt="Green Award" />
      <h1>Verification report – REGULATION (EU) 2022/91</h1>
      <p><b>Ship name, IMO number: {ship.name ?? '–'}, {ship.imo}</b></p>
      <p>This is to certify that the subject vessel is checked and verified by Green Award for compliance with the following mandatory and optional criteria referred to in Article 1(1) &amp; Article 1(2), respectively of the REGULATION (EU) 2022/91:</p>
      <table>
        <caption>List of criteria based on Regulation (EU) 2022/91</caption>
        <thead><tr><th>Nr.</th><th>Criteria</th><th>Compliance</th></tr></thead>
        <tbody>{criteria.map((c) => <tr key={c.n}><th>{c.n}</th><td>{c.text}</td><td>{ship.met.includes(c.n) ? 'Yes' : ship.na.includes(c.n) ? 'N/A' : 'No'}</td></tr>)}</tbody>
      </table>
      <div className="ww-sign">
        <div>Issue date: {dmy(ship.issued)}<br />Expiry date: {dmy(ship.validUntil)}</div>
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element -- printed page */}
          {signer.image ? <img src={signer.image} alt={`Signature of ${signer.name}`} /> : null}
          Green Award Foundation<br />{signer.name} / Executive Director
        </div>
      </div>
      <footer><span>Westerkade 7b, 3016 CL Rotterdam, Netherlands<br />www.greenaward.org</span><span>Ref. Code: SWM SSR / 20-03-2023 Version 1.4</span></footer>
    </div>
  );
}

/** Prints the report on its own A4 page through the browser's print dialog, which can also save it as a PDF. */
export function useWastePrint() {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  useEffect(() => {
    if (!sheet) return;
    const done = () => setSheet(null);
    window.addEventListener('afterprint', done);
    const t = window.setTimeout(() => window.print(), 400);
    return () => { window.removeEventListener('afterprint', done); window.clearTimeout(t); };
  }, [sheet]);
  return {
    print: setSheet,
    node: (): ReactNode => (sheet && typeof document !== 'undefined' ? createPortal(<div id="print-root" className="cert-print"><WasteReport {...sheet} /></div>, document.body) : null),
  };
}
