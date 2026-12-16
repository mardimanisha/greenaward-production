'use client';

import { useEffect } from 'react';
import { stopPreview } from '@/lib/preview';

/**
 * Account pages end any role preview left in this tab. The preview wins over a real sign-in, so without this a
 * person who previewed a role and then signs in as administrator would still see the preview.
 */
export function EndPreview() {
  useEffect(() => { stopPreview(); }, []);
  return null;
}
