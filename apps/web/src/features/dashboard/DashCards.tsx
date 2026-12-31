'use client';

import type { ReactNode } from 'react';
import { InfoTip } from '@/components/InfoTip';
import { TODAY } from '@/lib/format';

const DAY = 864e5;
/** Whole days from a date until the console's today (0 for today or later). */
export const ageDays = (d: string) => Math.max(0, Math.round((Date.parse(TODAY) - Date.parse(d)) / DAY));
export const daysText = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** A card's title with its explanation behind the (i), and the link to its page. */
export const CardHead = ({ title, tip, children }: { title: string; tip: ReactNode; children?: ReactNode }) => (
  <div className="card-h"><h2 className="ph-title">{title}<InfoTip label={`About ${title}`}>{tip}</InfoTip></h2>{children}</div>
);

/** A group heading inside a card's list ("In progress", "Next 2 weeks", "Later"). */
export const ListGroup = ({ children }: { children: ReactNode }) => <div className="list-group" role="heading" aria-level={3}>{children}</div>;
