import { notFound } from 'next/navigation';
import { isSchemeKey, type SchemeKey } from '@/lib/workspaces';

export type SchemeParams = Promise<{ scheme: string }>;

export async function schemeOf(params: SchemeParams): Promise<SchemeKey> {
  const { scheme } = await params;
  if (!isSchemeKey(scheme)) notFound();
  return scheme;
}
