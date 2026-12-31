'use client';

import { usePlatform } from '@/lib/platform';

/** For signed-in staff: says that something is saved on this computer only. Goes inside an (i); the sample-data preview shows nothing. */
export function LocalOnly() {
  const { remote } = usePlatform();
  return remote ? <> Saved on this computer only: colleagues do not see it.</> : null;
}
