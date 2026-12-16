import Link from 'next/link';
import { Icon } from './Icon';

/** The way back from a detail page to the list it belongs to. The label names that list: "Audits", not "Back". */
export function BackLink({ href, label }: { href: string; label: string }) {
  return <Link className="back-link" href={href}><Icon n="chevL" s={14} />Back to {label}</Link>;
}
