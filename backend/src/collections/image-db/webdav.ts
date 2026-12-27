import { GalleryStore } from 'picsur-shared/dist/dto/api/gallery.dto';

// The endpoint is an existing collection. Only create Picsur-owned children.
// Do not follow redirects with NAS credentials.
export async function webdav(
  config: GalleryStore,
  path: string,
  operation: 'read' | 'write' | 'delete',
  data?: Buffer,
  contentType = 'application/octet-stream',
): Promise<Buffer> {
  const url = new URL(config.endpoint);
  const parts = [config.prefix, ...path.split('/')];
  if (parts.some((p) => !p || p === '.' || p === '..' || p.includes('\\')))
    throw Error('Invalid WebDAV path');
  const base = url.pathname.replace(/\/+$/, '');
  const authorization =
    'Basic ' +
    Buffer.from(config.access + ':' + config.secret, 'utf8').toString('base64');
  async function request(method: string, pathname: string) {
    url.pathname = base + '/' + pathname;
    const response = await fetch(url, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: {
        Authorization: authorization,
        ...(method === 'PUT' ? { 'Content-Type': contentType } : {}),
      },
      body: method === 'PUT' ? data : undefined,
    });
    if (method === 'GET' && response.status === 200)
      return Buffer.from(await response.arrayBuffer());
    await response.body?.cancel();
    if (
      (method === 'MKCOL' && [201, 405].includes(response.status)) ||
      (method === 'PUT' && [200, 201, 204].includes(response.status)) ||
      (method === 'DELETE' && [200, 204, 404].includes(response.status))
    )
      return Buffer.alloc(0);
    throw Error('WebDAV ' + method + ' HTTP ' + response.status);
  }
  const encoded = parts.map(encodeURIComponent);
  if (operation === 'write') {
    for (let i = 1; i < encoded.length; i++)
      await request('MKCOL', encoded.slice(0, i).join('/') + '/');
  }
  return request(
    operation === 'write' ? 'PUT' : operation === 'read' ? 'GET' : 'DELETE',
    encoded.join('/'),
  );
}
