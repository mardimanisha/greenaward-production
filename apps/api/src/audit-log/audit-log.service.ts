import { Injectable } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import type { Actor } from '../auth/actor';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';

export interface AuditEntry {
  action: string;
  entity: string;
  entityId?: string;
  scheme?: SchemeKey;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
}

/** Writes who changed what (a staff member or a client: only the sign-in user id is kept). Pass the transaction client so the log row and the change succeed or fail together. */
@Injectable()
export class AuditLogService {
  constructor(private readonly database: DatabaseService) {}

  async record(actor: Pick<Actor, 'userId'> | null, entry: AuditEntry, tx?: Prisma.TransactionClient): Promise<void> {
    await (tx ?? this.database.db).auditLog.create({
      data: { actorUserId: actor?.userId, action: entry.action, entity: entry.entity, entityId: entry.entityId, scheme: entry.scheme, before: entry.before, after: entry.after },
    });
  }
}
