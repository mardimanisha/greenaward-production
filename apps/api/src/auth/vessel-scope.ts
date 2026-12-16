import { ForbiddenException } from '@nestjs/common';
import type { PrismaClient } from '../generated/prisma/client';

/**
 * Company-to-vessel access. A company contact covers all of the company's vessels (the default) or only the ones
 * Green Award listed for them. Answers null for all, or the vessel ids.
 */
export async function vesselScope(db: Pick<PrismaClient, 'clientContact'>, contactId: string): Promise<string[] | null> {
  const c = await db.clientContact.findUnique({ where: { id: contactId }, select: { allVessels: true, vessels: { select: { vesselId: true } } } });
  return !c || c.allVessels ? null : c.vessels.map((v) => v.vesselId);
}

/** A Prisma filter on a vessel id column: nothing for all vessels, otherwise only the listed ones. */
export const inScope = (scope: string[] | null) => (scope ? { in: scope } : undefined);

/** Refuses an action on a vessel the contact does not cover. */
export function assertVesselInScope(scope: string[] | null, vesselId: string | null | undefined) {
  if (!scope) return;
  if (!vesselId || !scope.includes(vesselId)) throw new ForbiddenException('Your account does not cover this vessel. Ask your company\'s main contact or Green Award.');
}
