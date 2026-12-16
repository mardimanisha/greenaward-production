import { Injectable, type OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PrismaClient } from '../generated/prisma/client';
import type { Env } from '../config/env';
import { createPrismaClient } from './client';

export type DatabaseState = 'ok' | 'down' | 'not configured';

/** Holds the one Prisma client of the API. Without DATABASE_URL the API still starts, but data routes answer 503. */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly client: PrismaClient | null;

  constructor(config: ConfigService<Env, true>) {
    const url = config.get('DATABASE_URL', { infer: true });
    this.client = url ? createPrismaClient(url, { max: config.get('DATABASE_POOL_MAX', { infer: true }) }) : null;
  }

  /** The database client. Throws 503 when no database is configured. */
  get db(): PrismaClient {
    if (!this.client) throw new ServiceUnavailableException('The database is not configured.');
    return this.client;
  }

  async state(): Promise<DatabaseState> {
    if (!this.client) return 'not configured';
    try {
      await this.client.$queryRaw`select 1`;
      return 'ok';
    } catch {
      return 'down';
    }
  }

  async onModuleDestroy() {
    await this.client?.$disconnect();
  }
}
