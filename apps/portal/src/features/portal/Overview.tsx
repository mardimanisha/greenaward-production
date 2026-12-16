'use client';

import Link from 'next/link';
import { attention, usePortal } from '@/components/PortalShell';
import { Icon, type IconName } from '@/components/Icon';
import { More, PageHero, Pill } from '@/components/ui';
import { certState, daysUntil, fmtDate, fmtMoney, invoiceOverdue, parseDate, vesselName } from '@/lib/data';
import { personFor, typeName } from '@/lib/workspaces';
import { progressLabel } from './Tracker';

interface Todo { key: string; icon: IconName; tone: 'warn' | 'bad'; title: string; text: string; href: string; cta: string }

/** Home page of a workspace, laid out like the greenaward.org home pages. */
export function Overview() {
  const { W, d, all, session } = usePortal();
  const b = `/${W.key}`;
  const n = attention(d);
  const first = session.name && session.name !== session.email ? session.name.split(' ')[0] : '';
  const certified = d.vessels.filter((v) => v.status === 'certified').length;
  const applied = d.vessels.filter((v) => v.status === 'applied').length;
  const open = d.invoices.filter((i) => i.status === 'open');
  const active = d.applications.find((a) => a.status !== 'certified');
  const upcoming = d.audits.filter((a) => a.status !== 'completed').sort((a, x) => a.date.localeCompare(x.date));
  const nextAudit = upcoming[0];
  const nextExpiry = [...d.certificates].sort((a, x) => a.expires.localeCompare(x.expires))[0];

  const todos: Todo[] = [
    ...d.applications.filter((a) => a.status === 'action').map<Todo>((a) => ({ key: a.id, icon: 'clipboard', tone: 'warn', title: `Application ${a.id} needs information`, text: a.note ?? 'Green Award asked for more information.', href: `${b}/applications/`, cta: 'Open application' })),
    ...d.audits.filter((a) => a.status === 'proposed').map<Todo>((a) => ({ key: a.id, icon: 'calendar', tone: 'warn', title: `Confirm the ${a.kind.toLowerCase()} date`, text: `${vesselName(d, a.vesselId)} · ${fmtDate(a.date)} · ${a.place}`, href: `${b}/audits/`, cta: 'Confirm or change' })),
    ...d.findings.filter((f) => f.status === 'open').map<Todo>((f) => { const days = daysUntil(f.due); return { key: f.id, icon: 'alert', tone: days < 0 ? 'bad' : 'warn', title: `Send a corrective action for finding ${f.id}`, text: `${vesselName(d, f.vesselId)} · ${days < 0 ? `overdue by ${-days} days` : `due ${fmtDate(f.due)}`}`, href: `${b}/findings/`, cta: 'Respond' }; }),
    ...d.invoices.filter(invoiceOverdue).map<Todo>((i) => ({ key: i.id, icon: 'coin', tone: 'bad', title: `Invoice ${i.number} is overdue`, text: `${fmtMoney(i.amount)} · was due ${fmtDate(i.due)}`, href: `${b}/invoices/`, cta: 'View invoice' })),
    ...d.certificates.filter((c) => certState(c) === 'expiring').map<Todo>((c) => ({ key: c.id, icon: 'award', tone: 'warn', title: `${c.kind} for ${vesselName(d, c.vesselId)} expires in ${daysUntil(c.expires)} days`, text: W.key === 'sea' ? 'The renewal survey keeps the certificate valid.' : 'Plan the re-inspection before the expiry date.', href: `${b}/certificates/`, cta: 'See certificate' })),
  ];

  return (
    <>
      <PageHero img={W.key === 'sea' ? '/img/sea.jpg' : '/img/inland.jpg'} title={first ? `Welcome back, ${first}` : 'Welcome back'}>
        <p>{all.organisation.name} in the Green Award {W.name.toLowerCase()} programme. Here you follow your applications, {W.audits.toLowerCase()}, findings and certificates.</p>
        <ul>
          <li><b>{certified} of {d.vessels.length}</b> {W.units.toLowerCase()} are Green Award certified{applied ? `, ${applied} in application` : ''}</li>
          {active ? <li>Application for <b>{vesselName(d, active.vesselId)}</b> is at <b>{progressLabel(W, active).toLowerCase()}</b></li> : null}
          {nextAudit ? <li>Next {W.audit.split(' ')[0].toLowerCase()}: <b>{fmtDate(nextAudit.date)}</b>, {vesselName(d, nextAudit.vesselId)}</li> : null}
          {todos.length ? <li><b>{todos.length} {todos.length === 1 ? 'thing needs' : 'things need'} your attention</b></li> : <li>Nothing needs your attention right now</li>}
        </ul>
        <div className="site-btns">
          <Link className="btn primary" href={`${b}/applications/new/`}>{W.applyLabel}</Link>
          <Link className="btn" href={`${b}/certificates/`}>My certificates</Link>
        </div>
      </PageHero>

      <section className="site-section" aria-labelledby="todo-t">
        <h2 id="todo-t" className="site-h2">What needs your attention</h2>
        {todos.length ? (
          <ul className="site-todo">
            {todos.map((t) => (
              <li key={t.key} className={`t-${t.tone}`}>
                <span className="site-todo-ico"><Icon n={t.icon} s={18} /></span>
                <div><b>{t.title}</b><span>{t.text}</span></div>
                <Link className="btn sm" href={t.href}>{t.cta}</Link>
              </li>
            ))}
          </ul>
        ) : <p className="muted">Nothing to do right now. We let you know here when Green Award needs something from you.</p>}
      </section>

      <section className="site-section" aria-label="Your certification">
        <div className="site-cards">
          <article className="site-card">
            <span className="site-card-ico"><Icon n="clipboard" s={22} /></span>
            <h3>Your application</h3>
            {active ? <p><b>{vesselName(d, active.vesselId)}</b> ({active.id}) was submitted on {fmtDate(active.submitted)} and is now at <b>{progressLabel(W, active).toLowerCase()}</b>.</p>
              : <p>You have no application in progress. Apply for another {W.unit.toLowerCase()} whenever you are ready.</p>}
            <More href={active ? `${b}/applications/` : `${b}/applications/new/`}>{active ? 'Follow your application' : W.applyLabel}</More>
          </article>
          <article className="site-card">
            <span className="site-card-ico"><Icon n="calendar" s={22} /></span>
            <h3>Next {W.audit.split(' ')[0].toLowerCase()}</h3>
            {nextAudit ? <p>{nextAudit.kind} of <b>{vesselName(d, nextAudit.vesselId)}</b> on <b>{fmtDate(nextAudit.date)}</b> in {nextAudit.place}, by {personFor(W, nextAudit.kind).toLowerCase()} {nextAudit.person}.{nextAudit.status === 'proposed' ? ' Please confirm the date.' : ''}</p>
              : <p>No {W.audits.toLowerCase()} are planned at the moment.</p>}
            <More href={`${b}/audits/`}>Planning and results</More>
          </article>
          <article className="site-card">
            <span className="site-card-ico"><Icon n="award" s={22} /></span>
            <h3>Certificates</h3>
            {nextExpiry ? <p>You hold {d.certificates.length} Green Award {d.certificates.length === 1 ? 'certificate' : 'certificates'}. The first to expire is for <b>{vesselName(d, nextExpiry.vesselId, 'your office')}</b>, on {fmtDate(nextExpiry.expires)}.</p>
              : <p>Your certificates appear here once Green Award issues them.</p>}
            <More href={`${b}/certificates/`}>View certificates</More>
          </article>
        </div>
      </section>

      <section className="site-full site-navy" aria-labelledby="glance-t">
        <div className="wrap">
          <h2 id="glance-t">Your {W.key === 'sea' ? 'fleet' : 'vessels'} at a glance</h2>
          <div className="site-figures">
            <Link href={`${b}/fleet/`}><b>{certified}</b><span>certified {W.units.toLowerCase()}</span></Link>
            <Link href={`${b}/applications/`}><b>{applied}</b><span>in application</span></Link>
            <Link href={`${b}/findings/`}><b>{n.findings}</b><span>open findings</span></Link>
            <Link href={`${b}/invoices/`}><b>{fmtMoney(open.reduce((s, i) => s + i.amount, 0))}</b><span>{open.length} open {open.length === 1 ? 'invoice' : 'invoices'}</span></Link>
          </div>
        </div>
      </section>

      <section className="site-section" aria-labelledby="fl-t">
        <div className="site-h2-row"><h2 id="fl-t" className="site-h2">Your {W.units.toLowerCase()}</h2><More href={`${b}/fleet/`}>All {W.units.toLowerCase()}</More></div>
        <div className="site-rows">
          {d.vessels.map((v) => {
            const c = d.certificates.find((x) => x.vesselId === v.id);
            const nx = upcoming.find((a) => a.vesselId === v.id);
            return (
              <div key={v.id} className="site-row">
                <div><b>{v.name}</b><span>{typeName(W, v.type)} · {W.idLabel.split(' ')[0]} {v.ref}</span></div>
                <div className="site-row-mid">{nx ? <span>{nx.kind} · {parseDate(nx.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span> : null}</div>
                {v.status === 'certified' && c ? <Pill tone={certState(c) === 'valid' ? 'good' : 'warn'}>Certified to {fmtDate(c.expires)}</Pill>
                  : v.status === 'applied' ? <Pill tone="brand">In application</Pill> : v.status === 'expired' ? <Pill tone="bad">Expired</Pill> : <Pill tone="neutral">Not enrolled</Pill>}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
