import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { FILE_STORE, LocalDiskStore, MemoryStore, S3Store, type FileStore } from './file-store';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';

/** Uploaded files (application documents, finding responses). FILE_STORE picks where they are kept. */
@Global()
@Module({
  controllers: [DocumentsController],
  providers: [
    {
      provide: FILE_STORE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): FileStore => {
        const kind = config.get('FILE_STORE', { infer: true });
        if (kind === 'memory') return new MemoryStore();
        if (kind === 's3') return new S3Store(config.get('FILES_BUCKET', { infer: true })!);
        return new LocalDiskStore(config.get('FILES_DIR', { infer: true }));
      },
    },
    DocumentsService,
  ],
  exports: [FILE_STORE],
})
export class FilesModule {}
