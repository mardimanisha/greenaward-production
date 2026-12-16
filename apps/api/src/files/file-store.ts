import { GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/**
 * Where uploaded files live. Pick one with FILE_STORE:
 * - `local`: a folder on the API's machine (FILES_DIR, default apps/api/.data/files). Development and single-server use.
 * - `memory`: kept in memory, gone on restart. Tests only.
 * - `s3`: a private S3 bucket (FILES_BUCKET). On AWS; access comes from the server's own role, so there are no keys to keep.
 */
export interface FileStore {
  readonly name: string;
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
}

export const FILE_STORE = Symbol('FILE_STORE');

/** Keys are made by the API (`documents/<uuid>`), never from a file name, so they cannot point outside the folder. */
const SAFE_KEY = /^[a-z]+\/[0-9a-f-]{36}$/;
const check = (key: string) => { if (!SAFE_KEY.test(key)) throw new Error(`Bad storage key: ${key}`); return key; };

export class LocalDiskStore implements FileStore {
  readonly name = 'local';
  private readonly root: string;
  constructor(dir: string) { this.root = resolve(dir); }

  async put(key: string, data: Buffer) {
    const path = join(this.root, check(key));
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, data, { flag: 'wx' }); // never overwrite: a stored file is final
  }

  async get(key: string) {
    try { return await readFile(join(this.root, check(key))); } catch { return null; }
  }
}

export class S3Store implements FileStore {
  readonly name = 's3';
  constructor(private readonly bucket: string, private readonly s3: Pick<S3Client, 'send'> = new S3Client({})) {}

  async put(key: string, data: Buffer) {
    // IfNoneMatch: never overwrite, as on disk.
    await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: check(key), Body: data, IfNoneMatch: '*' }));
  }

  async get(key: string) {
    try {
      const res = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: check(key) }));
      return res.Body ? Buffer.from(await res.Body.transformToByteArray()) : null;
    } catch (e) {
      // Only a missing file is "not there". No access or no connection is an error, not an empty answer.
      if (e instanceof NoSuchKey) return null;
      throw e;
    }
  }
}

export class MemoryStore implements FileStore {
  readonly name = 'memory';
  private readonly files = new Map<string, Buffer>();
  async put(key: string, data: Buffer) { this.files.set(check(key), Buffer.from(data)); }
  async get(key: string) { return this.files.get(check(key)) ?? null; }
}
