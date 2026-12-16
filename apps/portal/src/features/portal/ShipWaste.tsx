'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { usePortal } from '@/components/PortalShell';
import { Icon } from '@/components/Icon';
import { Empty, More, PageHead, Pill } from '@/components/ui';
import { fmtDate, vesselName } from '@/lib/data';
import { isShipWaste, SHIP_WASTE, WASTE_CRITERIA, WASTE_PORTS, WASTE_SITE } from '@/lib/ship-waste';
import { stepsFor } from '@/lib/workspaces';
import { PortalApplyEnv } from './apply/env';
import { ShipWasteApplication } from './apply/ShipWasteApplication';
import { ApplicationPill } from './Applications';
import { progressLabel } from './Tracker';

/** The module is for seagoing ships; the Inland workspace only says so. */
function SeaOnly({ children }: { children: ReactNode }) {
  const { W } = usePortal();
  if (W.key === 'sea') return <>{children}</>;
  return (
    <>
      <PageHead title="Ship Waste module" />
      <Empty icon="leaf" title="Only for seagoing ships" text="The Ship Waste module is part of Sea shipping." action={<Link className="btn primary sm" href="/sea/ship-waste/">Open it in Sea shipping</Link>} />
    </>
  );
}

const ApplyButton = () => <Link className="btn primary" href="/sea/ship-waste/apply/"><Icon n="plus" s={16} />Apply for the Ship Waste module</Link>;

/** What the module is, who needs it, the client's own applications and where to apply. */
export function ShipWaste() {
  const { W, d } = usePortal();
  const mine = d.applications.filter((a) => isShipWaste(a.programme));
  return (
    <SeaOnly>
      <PageHead kicker="Sea shipping · Regulation (EU) 2022/91" title="Ship Waste module" actions={<ApplyButton />}
        sub="Show that your ship produces less waste and handles it in a sustainable way. With the Green Award verification report, ships can get a reduction on the waste fee in EU ports." />

      <div className="pp-callout">
        <Icon n="info" />
        <div><b>Is your ship already Green Award certified?</b><p className="small">Then you do not need this application or an extra verification. Email <a href={`mailto:${W.email}`}>{W.email}</a> for more information.</p></div>
      </div>

      {mine.length ? (
        <section className="site-section" aria-labelledby="sw-mine">
          <div className="site-h2-row"><h2 id="sw-mine" className="site-h2">Your applications</h2><More href="/sea/applications/">Follow every step</More></div>
          <div className="site-rows">
            {mine.map((a) => (
              <div key={a.id} className="site-row">
                <div><b>{vesselName(d, a.vesselId)}</b><span>{a.id} · submitted {fmtDate(a.submitted)}</span></div>
                <div className="site-row-mid"><span>{progressLabel(W, a)}</span></div>
                <ApplicationPill a={a} />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="site-section" aria-labelledby="sw-how">
        <h2 id="sw-how" className="site-h2">How it works</h2>
        <ol className="sw-steps">
          {stepsFor(W, SHIP_WASTE).map((s, i) => <li key={s.title}><span className="sw-num" aria-hidden="true">{i + 1}</span><b>{s.title}</b><p>{s.text}</p></li>)}
        </ol>
      </section>

      <section className="site-section" aria-labelledby="sw-crit">
        <h2 id="sw-crit" className="site-h2">The 10 criteria</h2>
        <div className="card tablewrap">
          <table className="pp-table">
            <thead><tr><th>No.</th><th>Criterion</th><th>MARPOL</th><th>Type</th></tr></thead>
            <tbody>
              {WASTE_CRITERIA.map((c, i) => (
                <tr key={c.text}>
                  <td className="mono">{i + 1}</td><td>{c.text}</td><td style={{ whiteSpace: 'nowrap' }}>{c.annex}</td>
                  <td>{c.mandatory ? <Pill tone="brand">Mandatory</Pill> : <Pill tone="neutral">Optional</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">A short summary. The full text is in <a href={WASTE_SITE.regulation} target="_blank" rel="noopener noreferrer">Regulation (EU) 2022/91</a>.</p>
      </section>

      <section className="site-section" aria-labelledby="sw-ports">
        <h2 id="sw-ports" className="site-h2">Ports that use the module</h2>
        <div className="site-rows">{WASTE_PORTS.map((p) => <div key={p.name} className="site-row"><div><b>{p.name}</b><span>Since {p.since}</span></div></div>)}</div>
        <p className="small muted">See <a href={WASTE_SITE.about} target="_blank" rel="noopener noreferrer">greenaward.org</a> for the current list.</p>
        <div><ApplyButton /></div>
      </section>
    </SeaOnly>
  );
}

/** The greenaward.org Ship Waste module application form, filled in inside the portal. */
export function NewShipWaste() {
  return (
    <SeaOnly>
      <PageHead kicker="Sea shipping · Ship Waste module" title="Apply for the Ship Waste module"
        sub="One form per ship. After you submit, Green Award reviews the application, asks for additional documents and then verifies the ship on board." />
      <PortalApplyEnv cancelHref="/sea/ship-waste/"><ShipWasteApplication /></PortalApplyEnv>
    </SeaOnly>
  );
}
