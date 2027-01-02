import { INCENTIVE_KINDS, INCENTIVE_SHIP_TYPES, type IncentiveKind } from '@gaf/checklist-schema';
import type { PrismaClient } from '../generated/prisma/client';

/** One provider as it stands on greenaward.org. */
export interface SourceProvider {
  scheme: 'sea' | 'inland'; kind: IncentiveKind; name: string; incentive: string; shipTypes: string[];
  address?: string | null; country?: string | null; phone?: string | null; website?: string | null; info?: string | null;
}

/**
 * Adds the providers of the website list. Safe to repeat: one that is already there is left alone, also when staff changed it.
 * Nobody gets the monthly certificate changes yet: the website does not say who does, so staff choose that in the console.
 */
export async function importIncentiveProviders(prisma: PrismaClient, list: SourceProvider[], on: Date, { dryRun = false } = {}) {
  const wrong = list.filter((p) => !p.name?.trim() || !p.incentive?.trim() || !['sea', 'inland'].includes(p.scheme) || !INCENTIVE_KINDS.includes(p.kind)
    || p.shipTypes.some((t) => !(INCENTIVE_SHIP_TYPES as readonly string[]).includes(t)));
  if (wrong.length) throw new Error(`Not a valid provider: ${wrong.map((p) => `${p.scheme} ${p.name}`).join(', ')}. Nothing was added.`);
  const there = new Set((await prisma.incentiveProvider.findMany({ select: { scheme: true, name: true } })).map((p) => `${p.scheme}|${p.name}`));
  const data = list.filter((p) => !there.has(`${p.scheme}|${p.name}`)).map(({ scheme, kind, name, incentive, shipTypes, address, country, phone, website, info }) => ({
    scheme, kind, name, incentive, shipTypes, address, country, phone, website, info, updatedOn: on, updatedBy: 'greenaward.org',
  }));
  const added = dryRun ? data.length : (await prisma.incentiveProvider.createMany({ data, skipDuplicates: true })).count;
  return { added, alreadyThere: list.length - data.length };
}
