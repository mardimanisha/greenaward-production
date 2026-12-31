import type { ReactNode } from 'react';
import { initials } from '@/lib/initials';

/** A colleague's name with their initials in a round badge, so people are quick to find in a list. `children` go under the name. */
export function Person({ name, label, large, children }: { name: string; /** What to show instead of the plain name. */ label?: ReactNode; large?: boolean; children?: ReactNode }) {
  return (
    <span className={`person${large ? ' lg' : ''}`}>
      <span className="person-ini" aria-hidden="true">{initials(name)}</span>
      <span className="person-t"><span className="person-n">{label ?? name}</span>{children}</span>
    </span>
  );
}
