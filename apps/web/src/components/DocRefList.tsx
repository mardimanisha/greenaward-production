import { Icon } from './Icon';
import type { DocRef } from '@/lib/documents';

/** Green Award documents as compact rows: name, version and what it is for, with Download once a file is uploaded. */
export function DocRefList({ docs, label }: { docs: DocRef[]; label: string }) {
  if (!docs.length) return null;
  return (
    <ul className="docref" aria-label={label}>
      {docs.map((d) => (
        <li key={d.name}>
          <Icon n="file" s={16} />
          <span className="docref-t"><span><b>{d.name}</b>{d.version ? <span className="muted"> · {d.version}</span> : null}</span><span className="small muted">{d.use}</span></span>
          {d.file ? <a className="btn sm" href={d.file} download aria-label={`Download ${d.name}`}><Icon n="download" s={14} /> Download</a> : <span className="small muted nowrap">Not uploaded yet</span>}
        </li>
      ))}
    </ul>
  );
}
