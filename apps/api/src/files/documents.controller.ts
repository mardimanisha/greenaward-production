import { Controller, Get, Param, ParseUUIDPipe, Put, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
/** The one part of the Express response used here. */
type Response = { set(headers: Record<string, string>): unknown };
import { ClientAccess, RequirePermission } from '../auth/access.decorators';
import { ClientCompany, CurrentActor, CurrentClient, type Actor, type ClientActor, type ClientWorkspace } from '../auth/actor';
import { DocumentsService, MAX_BYTES, type Upload } from './documents.service';

/** Sends a stored file as a download, with a safe file name. Never shown inline, so a file cannot run as a page. */
function download(res: Response, f: { name: string; contentType: string; data: Buffer }) {
  const ascii = f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  res.set({
    'Content-Type': f.contentType,
    'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  return new StreamableFile(f.data);
}

@Controller()
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  /** The client uploads the content of a file recorded with their application or finding response. Form field "file". */
  @Put('portal/:scheme/documents/:id/content')
  @ClientAccess()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BYTES, files: 1 } }))
  upload(@CurrentClient() client: ClientActor, @ClientCompany() w: ClientWorkspace, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Upload | undefined) {
    return this.documents.upload(client, w, id, file);
  }

  @Get('portal/:scheme/documents/:id/content')
  @ClientAccess()
  async clientDownload(@ClientCompany() w: ClientWorkspace, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    return download(res, await this.documents.forClient(w, id));
  }

  /** Staff who may see applications download a client's file. */
  @Get('documents/:id/content')
  @RequirePermission('applications.view')
  async staffDownload(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    return download(res, await this.documents.forStaff(a, id));
  }
}
