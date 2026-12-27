import {
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHash,
  randomUUID,
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from 'node:crypto';
import { mkdir, readFile, writeFile, rm, realpath } from 'node:fs/promises';
import { resolve, dirname, relative, sep, isAbsolute } from 'node:path';
import {
  GalleryStore,
  StoreAction,
  StoreDetails,
} from 'picsur-shared/dist/dto/api/gallery.dto';
import { FileType2Ext, FileType2Mime } from 'picsur-shared/dist/dto/mimes.dto';
import { Fail, FT, ThrowIfFailed } from 'picsur-shared/dist/types/failable';
import { DataSource, EntityManager } from 'typeorm';
import { webdav } from './webdav.js';

function hash(data: Buffer) {
  return createHash('sha256').update(data).digest('hex');
}
interface Location {
  storage: string;
  path: string;
  body: Buffer | null;
}
type Config = GalleryStore;
type ExternalWrite = {
  owner: string;
  storage: string;
  id: string;
  path: string;
};
@Injectable()
export class GalleryStorage {
  private readonly log = new Logger(GalleryStorage.name);
  constructor(
    private ds: DataSource,
    private env: ConfigService,
  ) {}
  private readonly pending = new WeakMap<EntityManager, ExternalWrite[]>();
  // A filesystem or bucket write isn't rolled back by PostgreSQL. Queue orphaned
  // objects for the same reference-checked cleanup used by normal deletions.
  async transaction<T>(task: (m: EntityManager) => Promise<T>): Promise<T> {
    const writes: ExternalWrite[] = [];
    let manager: EntityManager | undefined;
    try {
      return await this.ds.transaction(async (m) => {
        manager = m;
        this.pending.set(m, writes);
        return task(m);
      });
    } catch (error) {
      for (const obj of writes) {
        try {
          await this.ds.query(
            'INSERT INTO gallery_object (id,owner,storage,path,digest,bytes) VALUES($1,$2,$3,$4,$5,0) ON CONFLICT DO NOTHING',
            [obj.id, obj.owner, obj.storage, obj.path, randomUUID()],
          );
        } catch {
          this.log.error('Unable to schedule cleanup of ' + obj.id);
        }
      }
      throw error;
    } finally {
      if (manager) this.pending.delete(manager);
    }
  }
  private key() {
    const key = Buffer.from(
      this.env.get<string>('PICSUR_STORAGE_KEY') ?? '',
      'base64',
    );
    if (key.length !== 32)
      throw Fail(
        FT.UsrValidation,
        '请配置 32 字节的 Base64 存储密钥 PICSUR_STORAGE_KEY',
      );
    return key;
  }
  private encode(c: Config) {
    if (c.kind === 'local')
      return JSON.stringify({ kind: c.kind, prefix: c.prefix });
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const data = Buffer.concat([
      cipher.update(JSON.stringify(c), 'utf8'),
      cipher.final(),
    ]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
  }
  private async config(
    m: EntityManager,
    id: string,
    writing = false,
  ): Promise<Config> {
    const [row] = await m.query(
      'SELECT kind,config,name FROM gallery_store WHERE id=$1' +
        (writing ? ' FOR SHARE' : ''),
      [id],
    );
    if (!row) throw Fail(FT.NotFound, '存储不存在');
    if (row.kind === 'local')
      return GalleryStore.create({
        name: row.name,
        endpoint: '',
        access: '',
        secret: '',
        ...JSON.parse(row.config),
      });
    const data = Buffer.from(row.config, 'base64');
    const d = createDecipheriv('aes-256-gcm', this.key(), data.subarray(0, 12));
    d.setAuthTag(data.subarray(12, 28));
    return GalleryStore.create(
      JSON.parse(
        Buffer.concat([d.update(data.subarray(28)), d.final()]).toString(),
      ),
    );
  }
  private async io(
    c: Config,
    path: string,
    op: 'read' | 'write' | 'delete',
    data?: Buffer,
    ContentType?: string,
  ): Promise<Buffer> {
    if (c.kind === 'webdav') return webdav(c, path, op, data, ContentType);
    if (c.kind === 'local') {
      const mount = this.env.get<string>('PICSUR_STORAGE_ROOT');
      if (!mount || !isAbsolute(mount))
        throw Fail(FT.UsrValidation, '请先挂载并配置 PICSUR_STORAGE_ROOT');
      const root = await realpath(mount),
        file = resolve(root, c.prefix, path);
      if (!file.startsWith(root + sep)) throw Fail(FT.Permission, '非法路径');
      const check = async (entry: string) => {
        const rel = relative(root, await realpath(entry));
        if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel))
          throw Fail(FT.Permission, '非法路径');
      };
      if (op === 'write') {
        let current = root;
        for (const part of relative(root, dirname(file)).split(sep)) {
          current = resolve(current, part);
          await mkdir(current, { recursive: true });
          await check(current);
        }
      } else {
        try {
          await check(dirname(file));
        } catch (error) {
          if (
            op === 'delete' &&
            (error as NodeJS.ErrnoException).code === 'ENOENT'
          )
            return Buffer.alloc(0);
          throw error;
        }
      }
      if (op === 'read') {
        await check(file);
        return readFile(file);
      }
      if (op === 'write') await writeFile(file, data!, { flag: 'wx' });
      else await rm(file, { force: true });
    } else {
      const s3 = new S3Client({
        endpoint: c.endpoint,
        region: c.region,
        forcePathStyle: c.pathStyle,
        maxAttempts: 2,
        requestChecksumCalculation: 'WHEN_REQUIRED',
        credentials: { accessKeyId: c.access, secretAccessKey: c.secret },
      });
      const ref = { Bucket: c.bucket, Key: c.prefix + '/' + path };
      const signal = AbortSignal.timeout(30000);
      try {
        if (op === 'write')
          await s3.send(
            new PutObjectCommand({ ...ref, Body: data, ContentType }),
            { abortSignal: signal },
          );
        else if (op === 'delete')
          await s3.send(new DeleteObjectCommand(ref), { abortSignal: signal });
        else {
          const result = await s3.send(new GetObjectCommand(ref), {
            abortSignal: signal,
          });
          return Buffer.from(await result.Body!.transformToByteArray());
        }
      } finally {
        s3.destroy();
      }
    }
    return Buffer.alloc(0);
  }
  private async probe(config: Config) {
    if (config.kind !== 'local') {
      if (
        !config.access ||
        !config.secret ||
        (config.kind === 's3' && (!config.region || !config.bucket))
      )
        throw Fail(FT.UsrValidation, '请填写完整的连接参数和凭据');
      if (config.kind === 'webdav' && config.access.includes(':'))
        throw Fail(FT.UsrValidation, 'WebDAV 用户名不能包含冒号');
      let url: URL;
      try {
        url = new URL(config.endpoint);
      } catch {
        throw Fail(FT.UsrValidation, '请输入完整的服务地址');
      }
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      )
        throw Fail(FT.UsrValidation, '无效的服务地址');
    }
    const probe = 'test/' + randomUUID(),
      bytes = randomBytes(24);
    try {
      await this.io(config, probe, 'write', bytes);
      try {
        if (!(await this.io(config, probe, 'read')).equals(bytes))
          throw Error();
      } finally {
        await this.io(config, probe, 'delete');
      }
    } catch {
      throw Fail(
        FT.UsrValidation,
        config.kind === 'webdav'
          ? 'WebDAV 测试失败，请检查目录地址、账号与创建目录、读写和删除权限'
          : '存储读写测试未通过，请检查挂载路径、端点与权限',
      );
    }
  }
  async add(config: Config) {
    const encoded = this.encode(config);
    await this.probe(config);
    await this.ds.query(
      'INSERT INTO gallery_store(name,kind,config) VALUES($1,$2,$3)',
      [config.name, config.kind, encoded],
    );
  }
  private async hasObjects(m: EntityManager, id: string) {
    const rows = await m.query(
      'SELECT 1 FROM gallery_object WHERE storage=$1 LIMIT 1',
      [id],
    );
    return rows.length > 0;
  }

  async details(id: string): Promise<StoreDetails> {
    const config = await this.config(this.ds.manager, id);
    return StoreDetails.create({
      ...config,
      hasObjects: await this.hasObjects(this.ds.manager, id),
    });
  }

  private async candidate(m: EntityManager, id: string, config: Config) {
    const previous = await this.config(m, id);
    if (previous.kind !== config.kind)
      throw Fail(FT.UsrValidation, '不能更改存储类型，请添加新的存储位置');
    const differentTarget =
      previous.endpoint !== config.endpoint ||
      (config.kind === 's3' &&
        (previous.bucket !== config.bucket ||
          previous.pathStyle !== config.pathStyle));
    if (
      (differentTarget || previous.prefix !== config.prefix) &&
      (await this.hasObjects(m, id))
    )
      throw Fail(
        FT.UsrValidation,
        '此存储仍有文件。请先把文件迁移到其他位置，再修改目录或端点。',
      );
    // Never forward a stored password to an edited endpoint or identity.
    if (!config.secret && config.kind !== 'local') {
      if (differentTarget || previous.access !== config.access)
        throw Fail(
          FT.UsrValidation,
          '连接地址或账户已改变，请重新输入密码或 Secret Key',
        );
      return { ...config, secret: previous.secret };
    }
    return config;
  }

  async manage(action: StoreAction) {
    if (action.type === 'test') {
      if (action.id === 'db') {
        await this.ds.query('SELECT 1');
        return;
      }
      return this.probe(await this.config(this.ds.manager, action.id));
    }
    if (action.type === 'probe') {
      const config = action.id
        ? await this.candidate(this.ds.manager, action.id, action.config)
        : action.config;
      return this.probe(config);
    }
    const id = action.id;
    await this.ds.transaction(async (m) => {
      if (action.type === 'default') {
        // Serialize competing changes, including a switch back to the built-in provider.
        await m.query(
          "SELECT pg_advisory_xact_lock(hashtext('gallery:default-store'))",
        );
        if (id !== 'db') await this.probe(await this.config(m, id, true));
        await m.query(
          'UPDATE gallery_store SET is_default=false WHERE is_default',
        );
        if (id !== 'db')
          await m.query(
            'UPDATE gallery_store SET is_default=true WHERE id=$1',
            [id],
          );
        return;
      }
      const [row] = await m.query(
        'SELECT is_default FROM gallery_store WHERE id=$1 FOR UPDATE',
        [id],
      );
      if (!row) throw Fail(FT.NotFound, '存储位置不存在');
      if (action.type === 'delete') {
        if (row.is_default)
          throw Fail(FT.UsrValidation, '请先将其他位置设为默认存储');
        if (
          (
            await m.query(
              'SELECT 1 FROM gallery_group WHERE storage=$1 LIMIT 1',
              [id],
            )
          ).length
        )
          throw Fail(
            FT.UsrValidation,
            '仍有分组使用这个位置，请先在「分组与防盗链」中更换存储。',
          );
        if (await this.hasObjects(m, id))
          throw Fail(
            FT.UsrValidation,
            '仍有文件在这个位置。请先迁移图片，检查回收站并等待后台清理完成。',
          );
        await m.query('DELETE FROM gallery_store WHERE id=$1', [id]);
        return;
      }
      const config = await this.candidate(m, id, action.config);
      const encoded = this.encode(config);
      await this.probe(config);
      await m.query('UPDATE gallery_store SET name=$2,config=$3 WHERE id=$1', [
        id,
        config.name,
        encoded,
      ]);
    });
  }
  async read(m: EntityManager, o: Location) {
    return o.storage === 'db'
      ? o.body!
      : this.io(await this.config(m, o.storage), o.path, 'read');
  }
  // Deduplication is per owner and provider. A shared object lives until its last reference disappears.
  async save(
    m: EntityManager,
    owner: string,
    storage: string,
    image: string,
    variant: string,
    filetype: string,
    data: Buffer,
    verify = false,
  ) {
    const [pref] = await m.query(
      'SELECT dedup FROM gallery_settings WHERE owner=$1',
      [owner],
    );
    const digest = pref?.dedup === false ? randomUUID() : hash(data);
    const key = [owner, storage, digest];
    await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      key.join(':'),
    ]);
    let [obj] = await m.query(
      'SELECT id,path FROM gallery_object WHERE owner=$1 AND storage=$2 AND digest=$3 FOR KEY SHARE',
      key,
    );
    if (!obj) {
      const id = randomUUID(),
        path =
          new Date().toISOString().slice(0, 7).replace('-', '/') +
          '/' +
          id +
          '.' +
          ThrowIfFailed(FileType2Ext(filetype));
      if (storage !== 'db') {
        const cfg = await this.config(m, storage, true);
        this.pending.get(m)?.push({ owner, storage, id, path });
        await this.io(
          cfg,
          path,
          'write',
          data,
          ThrowIfFailed(FileType2Mime(filetype)),
        );
        if (verify && !(await this.io(cfg, path, 'read')).equals(data))
          throw Fail(FT.Internal, '文件校验失败');
      }
      await m.query(
        'INSERT INTO gallery_object (owner,storage,digest,id,path,bytes,body) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [...key, id, path, data.length, storage === 'db' ? data : null],
      );
      obj = { id };
    } else if (verify && storage !== 'db') {
      const copied = await this.read(m, {
        storage,
        path: obj.path,
        body: null,
      });
      if (!copied.equals(data)) throw Fail(FT.Internal, '文件校验失败');
    }
    await m.query(
      `INSERT INTO gallery_file(image,variant,filetype,object_id) VALUES ($1,$2,$3,$4)
   ON CONFLICT(image,variant) DO UPDATE SET object_id=EXCLUDED.object_id,filetype=EXCLUDED.filetype,touched=now()`,
      [image, variant, filetype, obj.id],
    );
  }
  async move(m: EntityManager, owner: string, image: string, target: string) {
    const files = await m.query(
      `SELECT variant,filetype,storage,path,body FROM gallery_file f JOIN gallery_object o ON o.id=f.object_id
   WHERE image=$1 AND variant IN ('master','original')
   UNION ALL SELECT variant,filetype,'db', '',data FROM e_image_file_backend WHERE image_id=$1`,
      [image],
    );
    if (!files.some((f: { variant: string }) => f.variant === 'master'))
      throw Fail(FT.NotFound, '找不到主图');
    if (files.every((f: { storage: string }) => f.storage === target)) return;
    for (const row of files)
      await this.save(
        m,
        owner,
        target,
        image,
        row.variant,
        row.filetype,
        await this.read(m, row),
        true,
      );
    await m.query(
      "DELETE FROM gallery_file WHERE image=$1 AND variant NOT IN ('master','original')",
      [image],
    );
    await m.query('DELETE FROM e_image_derivative_backend WHERE image_id=$1', [
      image,
    ]);
    await m.query('DELETE FROM e_image_file_backend WHERE image_id=$1', [
      image,
    ]);
  }
  async cleanup() {
    await this.ds
      .query(`DELETE FROM e_image_backend i USING gallery_item t WHERE i.id=t.image AND
   t.trashed < now()-COALESCE((SELECT days FROM gallery_settings WHERE owner=i.user_id),30)*interval '1 day'`);
    const rows = await this.ds.query(
      `SELECT id FROM gallery_object o WHERE NOT EXISTS(SELECT 1 FROM gallery_file WHERE object_id=o.id) ORDER BY created LIMIT 100`,
    );
    for (const row of rows)
      try {
        await this.ds.transaction(async (m) => {
          const [o] = await m.query(
            'SELECT storage,path FROM gallery_object WHERE id=$1 FOR UPDATE',
            [row.id],
          );
          if (
            !o ||
            (
              await m.query(
                'SELECT 1 FROM gallery_file WHERE object_id=$1 LIMIT 1',
                [row.id],
              )
            ).length
          )
            return;
          if (o.storage !== 'db')
            await this.io(await this.config(m, o.storage), o.path, 'delete');
          await m.query('DELETE FROM gallery_object WHERE id=$1', [row.id]);
        });
      } catch {
        this.log.warn(
          'Could not remove unreferenced image object, retrying next cleanup',
        );
      }
  }
}
