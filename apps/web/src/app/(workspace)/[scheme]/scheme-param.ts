import { notFound } from 'next/navigation';
import type { SchemeKey } from '@gaf/checklist-schema';
import { isSchemeKey } from '@/lib/schemes';

export type SchemeParams = Promise<{ scheme: string }>;

export async function schemeOf(params: SchemeParams): Promise<SchemeKey> {
  const { scheme } = await params;
  if (!isSchemeKey(scheme)) notFound();
  return scheme;
}
