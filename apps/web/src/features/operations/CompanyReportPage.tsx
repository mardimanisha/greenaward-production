'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { SchemeKey } from '@gaf/checklist-schema';
import { PageHead } from '@/components/PageHead';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { BenchmarkReport, exportBenchmark, useBenchmark } from './BenchmarkReport';

/** The benchmark report of one company: its office audit and all its certified ships. */
export function CompanyReportPage({ scheme }: { scheme: SchemeKey }) {
  const company = useSearchParams().get('name') ?? '';
  const { S, ix } = useWorkspace(scheme);
  const { bench, certs } = useBenchmark(scheme);
  const back = { href: routes.statistics(scheme, 'benchmarking', 'companies', company), label: 'company benchmarking' };
  if (!bench.companies.some((c) => c.company === company)) return <div className="card empty">This company has no benchmark report yet. It needs a certified {S.unit.toLowerCase()} with a completed {S.audit.toLowerCase()}. <Link href={back.href}>Back to {back.label}</Link></div>;
  return (
    <>
      <PageHead back={back} title={company} sub={`How this company and its certified ${S.units.toLowerCase()} score compared with all Green Award ${S.units.toLowerCase()}. Other clients are not named, so it can be given to the client.`}>
        <button className="btn" onClick={() => exportBenchmark({ scheme, S, ix, bench, subject: { company } })}>Export (Excel)</button>
        <button className="btn primary" onClick={() => window.print()}>Print or save as PDF</button>
      </PageHead>
      <BenchmarkReport scheme={scheme} bench={bench} certs={certs} subject={{ company }} />
    </>
  );
}
