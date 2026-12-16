import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import type { MailTransport, OutgoingMail } from './mail.types';

/** One saved email, as the local test inbox keeps it. Attachments are base64. */
export interface SavedMail extends Omit<OutgoingMail, 'attachments'> {
  id: string;
  at: string;
  attachments: { filename: string; contentType: string; base64: string }[];
}

const ID = /^\d{8}T\d{6}-[0-9a-f]{8}$/;

/**
 * Local testing: every email is saved as a file in MAIL_INBOX_DIR (default apps/api/.data/mail) instead of being
 * sent, and can be read at http://localhost:4000/v1/dev/mail. Nothing leaves the machine, so test data with real
 * client addresses never reaches anyone.
 */
export class InboxTransport implements MailTransport {
  readonly name = 'inbox';
  private readonly dir: string;
  private readonly logger = new Logger('Mail');

  constructor(dir: string) { this.dir = resolve(dir); }

  async send(m: OutgoingMail): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const at = new Date();
    const id = `${at.toISOString().replace(/[-:]/g, '').slice(0, 15)}-${randomUUID().slice(0, 8)}`;
    const saved: SavedMail = {
      ...m, id, at: at.toISOString(),
      attachments: (m.attachments ?? []).map((a) => ({ filename: a.filename, contentType: a.contentType, base64: Buffer.from(a.content).toString('base64') })),
    };
    await writeFile(join(this.dir, `${id}.json`), JSON.stringify(saved, null, 2), { flag: 'wx' });
    this.logger.log(`[${m.kind}] to ${m.to.join(', ')}: ${m.subject} (saved in the test inbox)`);
  }

  /** Newest first. */
  async list(): Promise<SavedMail[]> {
    let files: string[];
    try { files = await readdir(this.dir); } catch { return []; }
    const ids = files.filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((f) => ID.test(f)).sort().reverse().slice(0, 200);
    return (await Promise.all(ids.map((id) => this.get(id)))).filter((x): x is SavedMail => !!x);
  }

  async get(id: string): Promise<SavedMail | null> {
    if (!ID.test(id)) return null;
    try { return JSON.parse(await readFile(join(this.dir, `${id}.json`), 'utf8')) as SavedMail; } catch { return null; }
  }
}
