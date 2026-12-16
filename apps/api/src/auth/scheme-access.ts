import { NotFoundException } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import type { Actor } from './actor';

/** Prisma filter for records in the person's workspaces. Use on every list query. */
export const inActorSchemes = (actor: Actor) => ({ scheme: { in: actor.schemes } });

/**
 * For a record fetched by id: refuses one outside the person's workspaces.
 * Answers 404, not 403, so people cannot learn which ids exist in the other workspace.
 */
export function assertInScheme<T extends { scheme: SchemeKey }>(actor: Actor, record: T | null | undefined): T {
  if (!record || !actor.schemes.includes(record.scheme)) throw new NotFoundException();
  return record;
}
