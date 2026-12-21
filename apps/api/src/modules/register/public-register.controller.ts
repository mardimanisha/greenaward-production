import { Controller, Get, Header, NotFoundException, Param } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Public } from '../../auth/access.decorators';
import { DatabaseService } from '../../database/database.service';
import { publicRegister, type PublicRegister } from './public-register';

const KEEP_MS = 5 * 60_000;

/** Ships, companies (with contacts and addresses) and certificates for the role preview, without signing in. Read-only, and only the fields in public-register.ts. Private caching only: it holds contact details. */
@Controller('public')
export class PublicRegisterController {
  /** Kept for five minutes, so repeated visits without a sign-in do not load the database. */
  private readonly kept = new Map<SchemeKey, { at: number; value: Promise<PublicRegister> }>();

  constructor(private readonly database: DatabaseService) {}

  @Get(':scheme/register') @Public() @Header('Cache-Control', 'private, max-age=300') @Header('X-Robots-Tag', 'noindex')
  register(@Param('scheme') scheme: string): Promise<PublicRegister> {
    if (scheme !== 'sea' && scheme !== 'inland') throw new NotFoundException();
    const had = this.kept.get(scheme);
    if (had && Date.now() - had.at < KEEP_MS) return had.value;
    const value = publicRegister(this.database.db, scheme);
    this.kept.set(scheme, { at: Date.now(), value });
    value.catch(() => this.kept.delete(scheme));
    return value;
  }
}
