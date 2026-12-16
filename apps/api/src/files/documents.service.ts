import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { AuditLogService } from '../audit-log/audit-log.service';
import type { Actor, ClientActor, ClientWorkspace } from '../auth/actor';
import { assertInScheme } from '../auth/scheme-access';
import { DatabaseService } from '../database/database.service';
import { FILE_STORE, type FileStore } from './file-store';

export const MAX_BYTES = 16 * 1024 * 1024;

/** File types clients may send: documents, scans and photos. Anything else is refused. */
const ALLOWED: Record<string, string[]> = {
  'application/pdf': ['%PDF'],
  'image/jpeg': ['\xff\xd8\xff'],
  'image/png': ['\x89PNG'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['PK'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['PK'],
  'application/msword': ['\xd0\xcf\x11\xe0'],
  'application/vnd.ms-excel': ['\xd0\xcf\x11\xe0'],
};

export interface Upload { buffer: Buffer; mimetype: string; size: number; originalname: string }

/**
 * The content of documents whose details were recorded with an application or a finding response. A client uploads
 * the file once (it cannot be replaced); the client and Green Award staff of that workspace can download it.
 */
@Injectable()
export class DocumentsService {
  constructor(private readonly database: DatabaseService, private readonly log: AuditLogService, @Inject(FILE_STORE) private readonly store: FileStore) {}

  private get db() { return this.database.db; }

  async upload(client: ClientActor, w: ClientWorkspace, id: string, file: Upload | undefined) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a file to upload (form field "file").');
    if (file.size > MAX_BYTES) throw new PayloadTooLargeException('Files can be up to 16 MB.');
    const magic = ALLOWED[file.mimetype];
    const head = file.buffer.subarray(0, 8).toString('latin1');
    if (!magic || !magic.some((m) => head.startsWith(m))) throw new BadRequestException('Send a PDF, a JPEG or PNG photo, or a Word or Excel file.');

    const doc = await this.db.document.findFirst({ where: { id, companyId: w.companyId, scheme: w.scheme } });
    if (!doc) throw new NotFoundException();
    if (doc.storageKey) throw new ConflictException('This file has already been uploaded.');

    const key = `documents/${doc.id}`;
    await this.store.put(key, file.buffer);
    return this.db.$transaction(async (tx) => {
      const after = await tx.document.update({ where: { id }, data: { storageKey: key, size: file.size, contentType: file.mimetype } });
      await this.log.record({ userId: client.userId }, { action: 'document.upload', entity: 'document', entityId: id, scheme: w.scheme, after: { name: after.name, size: file.size, type: file.mimetype } }, tx);
      return { id: after.id, name: after.name, size: after.size, uploaded: true };
    });
  }

  /** For the client: only their own company's documents. */
  async forClient(w: ClientWorkspace, id: string) {
    return this.read(await this.db.document.findFirst({ where: { id, companyId: w.companyId, scheme: w.scheme } }));
  }

  /** For staff: any document in one of their workspaces. */
  async forStaff(actor: Actor, id: string) {
    return this.read(assertInScheme(actor, await this.db.document.findUnique({ where: { id } })));
  }

  private async read(doc: { name: string; contentType: string | null; storageKey: string | null } | null) {
    if (!doc) throw new NotFoundException();
    if (!doc.storageKey) throw new NotFoundException('The file itself has not been uploaded.');
    const data = await this.store.get(doc.storageKey);
    if (!data) throw new NotFoundException('The file could not be found in storage.');
    return { name: doc.name, contentType: doc.contentType ?? 'application/octet-stream', data };
  }
}
