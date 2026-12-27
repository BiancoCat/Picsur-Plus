import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  inherited,
  GalleryStore,
} from 'picsur-shared/dist/dto/api/gallery.dto';
import { permits } from '../dist/collections/image-db/gallery.service.js';
import { GalleryStorage } from '../dist/collections/image-db/gallery-storage.service.js';

test('storage, format and access inherit independently', () => {
  const rule = { mode: 'private', empty: false, domains: [] };
  const groups = [
    { id: 'a', name: 'Blog', storage: 'nas', format: 'webp', policy: rule },
    { id: 'b', name: 'Travel', parent: 'a', storage: 'bucket' },
    { id: 'c', name: 'Japan', parent: 'b', format: 'original' },
  ];
  assert.deepEqual(inherited(groups, 'c'), {
    storage: 'bucket',
    format: 'original',
    policy: rule,
    path: 'Blog / Travel / Japan',
  });
  assert.equal(inherited(groups, null).storage, 'db');
  assert.throws(() => inherited(groups, 'missing'));
  groups[0].parent = 'c';
  assert.throws(() => inherited(groups, 'a'));
});

test('the site default applies to ungrouped uploads and groups without a storage override', () => {
  const groups = [
    { id: 'a', name: 'Team', storage: null },
    { id: 'b', name: 'Photos', parent: 'a', storage: null },
  ];
  assert.equal(inherited(groups, null, 'nas').storage, 'nas');
  assert.equal(inherited(groups, 'b', 'nas').storage, 'nas');
  groups[0].storage = 'db';
  assert.equal(inherited(groups, 'b', 'nas').storage, 'db');
  groups[1].storage = 'bucket';
  assert.equal(inherited(groups, 'b', 'nas').storage, 'bucket');
});

test('referrer uses host boundaries, wildcard subdomains and explicit empty policy', () => {
  const rule = {
    mode: 'allow',
    domains: ['blog.example.com', '*.images.example.org'],
    empty: false,
  };
  assert.ok(permits(rule, 'https://BLOG.example.com:8443/a'));
  assert.ok(permits(rule, 'https://a.b.images.example.org'));
  for (const ref of [
    undefined,
    'https://images.example.org',
    'https://blog.example.com.evil.test',
    'https://blog.example.com@evil.test',
    'file:///blog.example.com',
    'invalid',
  ])
    assert.equal(permits(rule, ref), false);
  assert.equal(
    permits({ ...rule, mode: 'deny' }, 'https://blog.example.com'),
    false,
  );
  assert.equal(permits({ ...rule, mode: 'deny' }, 'https://example.net'), true);
  assert.equal(permits({ ...rule, empty: true }), true);
  assert.equal(
    permits({ ...rule, mode: 'private' }, 'https://blog.example.com'),
    false,
  );
});

const local = {
  kind: 'local',
  name: 'Test mount',
  prefix: 'pictures',
  access: '',
  secret: '',
  endpoint: '',
  region: '',
  bucket: '',
  pathStyle: true,
};

test('mount probe cleans up and rejects paths outside prefix', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'picsur-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let saved;
  const storage = new GalleryStorage(
    {
      query: async (_, params) => {
        saved = params;
      },
    },
    { get: () => root },
  );
  await storage.add(GalleryStore.create(local));
  assert.deepEqual(await readdir(join(root, local.prefix, 'test')), []);
  assert.equal(JSON.parse(saved[2]).prefix, local.prefix);
  assert.throws(() => GalleryStore.create({ ...local, prefix: '../outside' }));
});

test('S3 probe uses a signed write, read and delete, and stores no plaintext credentials', async (t) => {
  let saved, body;
  const requests = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const path = new URL(req.url, 'http://localhost').pathname;
    requests.push({
      method: req.method,
      path,
      signed: req.headers.authorization?.startsWith('AWS4-HMAC-SHA256 '),
    });
    if (req.method === 'PUT') body = Buffer.concat(chunks);
    if (req.method === 'DELETE') res.statusCode = 204;
    res.end(req.method === 'GET' ? body : undefined);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const key = randomBytes(32).toString('base64');
  const config = {
    ...local,
    kind: 's3',
    bucket: 'sample',
    region: 'us-east-1',
    endpoint: 'http://127.0.0.1:' + server.address().port,
    access: 'example-access',
    secret: 'example-secret',
  };
  const storage = new GalleryStorage(
    {
      query: async (_, params) => {
        saved = params;
      },
    },
    { get: () => key },
  );
  await storage.add(GalleryStore.create(config));
  assert.deepEqual(
    requests.map((r) => r.method),
    ['PUT', 'GET', 'DELETE'],
  );
  assert.ok(requests.every((r) => r.signed && r.path === requests[0].path));
  assert.ok(requests[0].path.startsWith('/sample/pictures/test/'));
  assert.ok(
    saved[2] &&
      !saved[2].includes(config.secret) &&
      !saved[2].includes(config.access),
  );
  const manager = { query: async () => [{ kind: 's3', config: saved[2] }] };
  assert.deepEqual(
    await storage.read(manager, { storage: 'bucket', path: 'photo.png' }),
    body,
  );
  assert.equal(requests[3].path, '/sample/pictures/photo.png');
});

test('aborted storage transactions schedule external writes for reference-checked cleanup', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'picsur-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const manager = {
    query: async (sql) =>
      sql.includes('FROM gallery_store')
        ? [{ kind: 'local', config: JSON.stringify(local) }]
        : [],
  };
  const cleanup = [];
  const storage = new GalleryStorage(
    {
      transaction: (task) => task(manager),
      query: async (sql, params) => cleanup.push(params),
    },
    { get: () => root },
  );
  await assert.rejects(
    storage.transaction(async (m) => {
      await storage.save(
        m,
        'owner',
        'mount',
        'image',
        'master',
        'image:png',
        Buffer.from('example'),
        true,
      );
      throw Error('rollback');
    }),
    /rollback/,
  );
  assert.equal(cleanup.length, 1);
  assert.equal(cleanup[0][2], 'mount');
  assert.ok(cleanup[0][3].endsWith(cleanup[0][0] + '.png'));
});

test('WebDAV creates nested paths, encrypts credentials and verifies round trips', async (t) => {
  const objects = new Map(),
    dirs = new Set(),
    keys = [];
  const user = 'alice',
    secret = 'demo-password';
  const server = createServer(async (req, res) => {
    if (
      req.headers.authorization !==
      'Basic ' + Buffer.from(user + ':' + secret).toString('base64')
    ) {
      res.writeHead(401).end();
      return;
    }
    const name = decodeURIComponent(req.url);
    keys.push([req.method, name]);
    if (req.method === 'MKCOL') {
      res.statusCode = dirs.has(name) ? 405 : 201;
      dirs.add(name);
    } else if (req.method === 'PUT') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      objects.set(name, Buffer.concat(chunks));
      res.statusCode = 201;
    } else if (req.method === 'GET') {
      if (objects.has(name)) {
        res.end(objects.get(name));
        return;
      }
      res.statusCode = 404;
    } else if (req.method === 'DELETE') {
      res.statusCode = objects.delete(name) ? 204 : 404;
    } else res.statusCode = 405;
    res.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const key = randomBytes(32).toString('base64');
  let saved;
  const config = GalleryStore.create({
    kind: 'webdav',
    access: user,
    secret,
    prefix: 'picsur',
    name: 'NAS',
    endpoint:
      'http://127.0.0.1:' +
      server.address().port +
      '/remote.php/dav/files/用户/',
  });
  const storage = new GalleryStorage(
    {
      query: async (_, args) => {
        saved = args;
      },
    },
    { get: () => key },
  );
  await assert.rejects(storage.add({ ...config, secret: 'invalid' }));
  assert.equal(saved, undefined);
  await storage.add(config);
  assert.deepEqual(
    keys.map((k) => k[0]),
    ['MKCOL', 'MKCOL', 'PUT', 'GET', 'DELETE'],
  );
  assert.equal(objects.size, 0);
  assert.equal(saved[1], 'webdav');
  assert.ok(!saved[2].includes(secret));
  const manager = {
    query: async (sql) =>
      sql.includes('FROM gallery_store')
        ? [{ kind: 'webdav', config: saved[2] }]
        : [],
  };
  const admin = new GalleryStorage({ manager }, { get: () => key });
  const details = await admin.details('nas');
  assert.ok(!('secret' in details));
  assert.equal(details.hasObjects, false);
  const probe = (changes) =>
    admin.manage({
      type: 'probe',
      id: 'nas',
      config: { ...config, secret: '', ...changes },
    });
  await probe({ name: 'Renamed' });
  assert.equal(objects.size, 0);
  const count = keys.length;
  await assert.rejects(probe({ endpoint: config.endpoint + 'other/' }));
  await assert.rejects(probe({ access: 'bob' }));
  assert.equal(keys.length, count);
  const payload = Buffer.from([0xff, 0, 0x24, 0xf2]);
  const { webdav } = await import('../dist/collections/image-db/webdav.js');
  await webdav(config, '2026/12/test.jpg', 'write', payload, 'image/jpeg');
  assert.ok(objects.has('/remote.php/dav/files/用户/picsur/2026/12/test.jpg'));
  assert.deepEqual(
    await storage.read(manager, { storage: 'nas', path: '2026/12/test.jpg' }),
    payload,
  );
  await webdav(config, '2026/12/test.jpg', 'delete');
  await webdav(config, '2026/12/test.jpg', 'delete');
  assert.equal(objects.size, 0);
  await assert.rejects(webdav(config, '../escape', 'read'));
});

test('a store must be unused and non-default before its connection can be removed', async () => {
  let state = 'default';
  const deleted = [];
  const manager = {
    async query(sql, args) {
      if (sql.startsWith('SELECT is_default'))
        return [{ is_default: state === 'default' }];
      if (sql.includes('FROM gallery_group'))
        return state === 'group' ? [{}] : [];
      if (sql.includes('FROM gallery_object'))
        return state === 'object' ? [{}] : [];
      if (sql.startsWith('DELETE FROM gallery_store'))
        return deleted.push(...args);
      assert.fail('Unexpected statement ' + sql);
    },
  };
  const storage = new GalleryStorage({ transaction: (f) => f(manager) }, {});
  const remove = () => storage.manage({ type: 'delete', id: 'nas' });
  for (const [reason, expected] of [
    ['default', '默认'],
    ['group', '分组'],
    ['object', '文件'],
  ]) {
    state = reason;
    await assert.rejects(remove(), (error) =>
      error.getReason().includes(expected),
    );
  }
  assert.deepEqual(deleted, []);
  state = 'free';
  await remove();
  assert.deepEqual(deleted, ['nas']);
});

test('a failed probe leaves the old default untouched', async () => {
  const manager = {
    async query(sql) {
      if (sql.includes('pg_advisory_xact_lock')) return [];
      if (sql.includes('FROM gallery_store'))
        return [
          { name: local.name, kind: local.kind, config: JSON.stringify(local) },
        ];
      assert.fail('Unexpected statement ' + sql);
    },
  };
  const storage = new GalleryStorage(
    { transaction: (f) => f(manager) },
    { get: () => undefined },
  );
  await assert.rejects(
    storage.manage({ type: 'default', id: 'missing-mount' }),
    (error) => error.getReason().includes('测试未通过'),
  );
});
