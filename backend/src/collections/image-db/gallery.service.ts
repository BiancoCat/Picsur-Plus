import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Fail, FT } from 'picsur-shared/dist/types/failable';
import {
  GalleryConfig,
  GalleryData,
  GalleryAction,
  Group,
  Policy,
  inherited,
} from 'picsur-shared/dist/dto/api/gallery.dto';
import { GalleryStorage } from './gallery-storage.service.js';

export function permits(policy: Policy, referer?: string) {
  if (policy.mode === 'public') return true;
  if (policy.mode === 'private') return false;
  if (!referer) return policy.empty;
  let source: URL;
  try {
    source = new URL(referer);
  } catch {
    return false;
  }
  if (!['https:', 'http:'].includes(source.protocol)) return false;
  const host = source.hostname.toLowerCase().replace(/\.$/, '');
  const match = policy.domains.some((d) =>
    d.startsWith('*.') ? host.endsWith(d.slice(1)) : host === d,
  );
  return policy.mode === 'allow' ? match : !match;
}
@Injectable()
export class GalleryService {
  constructor(
    private ds: DataSource,
    private storage: GalleryStorage,
  ) {}
  async defaultFolder(owner: string): Promise<string | undefined> {
    const [pref] = await this.ds.query(
      'SELECT folder FROM gallery_settings WHERE owner=$1',
      [owner],
    );
    return pref?.folder ?? undefined;
  }
  async groups(owner: string, m = this.ds.manager): Promise<Group[]> {
    return m.query(
      'SELECT id,name,parent,storage,format,policy FROM gallery_group WHERE owner=$1 ORDER BY name,id',
      [owner],
    );
  }
  async defaultStorage(m = this.ds.manager): Promise<string> {
    const [current] = await m.query(
      'SELECT id FROM gallery_store WHERE is_default',
    );
    return current?.id ?? 'db';
  }
  async config(owner: string): Promise<GalleryConfig> {
    const [groups, stores, settings] = await Promise.all([
      this.groups(owner),
      this.ds.query(
        'SELECT id,name,kind,is_default FROM gallery_store ORDER BY name',
      ),
      this.ds.query(
        'SELECT folder,dedup,days FROM gallery_settings WHERE owner=$1',
        [owner],
      ),
    ]);
    return {
      groups,
      defaultStorage:
        stores.find((item: { is_default: boolean }) => item.is_default)?.id ??
        'db',
      stores: [
        { id: 'db', kind: 'db', name: 'PostgreSQL' },
        ...stores.map(
          ({ id, name, kind }: GalleryConfig['stores'][number]) => ({
            id,
            name,
            kind,
          }),
        ),
      ],
      settings: settings[0] ?? { days: 30, dedup: true, folder: null },
    };
  }
  async data(owner: string): Promise<GalleryData> {
    const [photos, config, albums, links] = await Promise.all([
      this.ds.query(
        `SELECT i.id,i.file_name AS name,i.created,i.expires_at AS expires,t.folder,t.policy,t.trashed,
   coalesce(o.storage,'db') storage,coalesce(o.bytes,octet_length(old.data),0) bytes,coalesce(f.filetype,old.filetype,'') filetype
   FROM e_image_backend i LEFT JOIN gallery_item t ON t.image=i.id
   LEFT JOIN gallery_file f ON f.image=i.id AND f.variant='master'
   LEFT JOIN gallery_object o ON o.id=f.object_id
   LEFT JOIN e_image_file_backend old ON old.image_id=i.id AND old.variant='master'
   WHERE i.user_id=$1 AND (i.expires_at IS NULL OR i.expires_at>now()) ORDER BY i.created DESC`,
        [owner],
      ),
      this.config(owner),
      this.ds.query(
        `SELECT a.id,a.name,ARRAY(SELECT m.image FROM gallery_member m JOIN e_image_backend i ON i.id=m.image WHERE m.album=a.id ORDER BY (m.image=a.cover) DESC, i.created DESC) items FROM gallery_album a WHERE a.owner=$1 ORDER BY name`,
        [owner],
      ),
      this.ds.query(
        'SELECT token,image,policy,expires FROM gallery_link JOIN e_image_backend ON image=id WHERE user_id=$1 AND (expires IS NULL OR expires>now())',
        [owner],
      ),
    ]);
    return {
      photos,
      albums,
      ...config,
      links,
    };
  }
  async edit(owner: string, a: GalleryAction) {
    await this.storage.transaction(async (m) => {
      const groups = await this.groups(owner, m);
      const valid = (id: string | null) => {
        if (id !== null && !groups.some((g) => g.id === id))
          throw Fail(FT.NotFound, '分组不存在');
      };
      if (a.type === 'group') {
        valid(a.parent);
        if (
          a.storage &&
          a.storage !== 'db' &&
          !(
            await m.query(
              'SELECT 1 FROM gallery_store WHERE id=$1 FOR KEY SHARE',
              [a.storage],
            )
          ).length
        )
          throw Fail(FT.NotFound, '存储不存在');
        if (a.id) {
          valid(a.id);
          await m.query(
            'UPDATE gallery_group SET name=$1,storage=$2,format=$3,policy=$4 WHERE owner=$5 AND id=$6',
            [a.name, a.storage, a.format, a.policy, owner, a.id],
          );
        } else
          await m.query(
            'INSERT INTO gallery_group(name,storage,format,policy,owner,parent) VALUES($1,$2,$3,$4,$5,$6)',
            [a.name, a.storage, a.format, a.policy, owner, a.parent],
          );
        return;
      }
      if (a.type === 'settings') {
        valid(a.folder);
        await m.query(
          'INSERT INTO gallery_settings(owner,dedup,days,folder) VALUES($1,$2,$3,$4) ON CONFLICT(owner) DO UPDATE SET dedup=$2,days=$3,folder=$4',
          [owner, a.dedup, a.days, a.folder],
        );
        return;
      }
      if (a.type === 'album') {
        const [album] = await m.query(
          'INSERT INTO gallery_album(owner,name) VALUES($1,$2) RETURNING id',
          [owner, a.name],
        );
        if (a.ids)
          await m.query(
            'INSERT INTO gallery_member SELECT $1,id FROM e_image_backend WHERE user_id=$2 AND id=ANY($3::uuid[])',
            [album.id, owner, a.ids],
          );
        return;
      }
      if (a.type === 'revoke') {
        await m.query(
          'DELETE FROM gallery_link USING e_image_backend i WHERE i.id=image AND i.user_id=$1 AND token=$2',
          [owner, a.token],
        );
        return;
      }
      const ids = 'ids' in a ? a.ids : [a.id];
      const rows = await m.query(
        `SELECT i.id,t.folder,t.policy,t.trashed FROM e_image_backend i LEFT JOIN gallery_item t ON i.id=t.image
    WHERE i.user_id=$1 AND i.id=ANY($2::uuid[]) ORDER BY i.id FOR UPDATE OF i`,
        [owner, ids],
      );
      if (rows.length !== ids.length) throw Fail(FT.NotFound, '图片不存在');
      if (
        a.type === 'member' &&
        !(
          await m.query(
            'SELECT id FROM gallery_album WHERE owner=$1 AND id=$2',
            [owner, a.album],
          )
        ).length
      )
        throw Fail(FT.NotFound, '相册不存在');
      const fallback =
        a.type === 'move' && a.migrate ? await this.defaultStorage(m) : 'db';
      for (const row of rows) {
        const id = row.id;
        if (row.trashed && a.type !== 'trash')
          throw Fail(FT.NotFound, '图片已删除');
        await m.query(
          'INSERT INTO gallery_item(image) VALUES($1) ON CONFLICT DO NOTHING',
          [id],
        );
        const current = row.policy ?? inherited(groups, row.folder).policy;
        switch (a.type) {
          case 'move': {
            valid(a.folder);
            const dest = inherited(groups, a.folder, fallback);
            if (a.migrate) await this.storage.move(m, owner, id, dest.storage);
            const override =
              row.policy ??
              (a.preserve &&
              JSON.stringify(dest.policy) !== JSON.stringify(current)
                ? current
                : null);
            await m.query(
              'UPDATE gallery_item SET folder=$2,policy=$3 WHERE image=$1',
              [id, a.folder, override],
            );
            break;
          }
          case 'cover':
            await m.query(
              'UPDATE gallery_album SET cover=$1 WHERE id=$2 AND owner=$3 AND EXISTS(SELECT 1 FROM gallery_member WHERE album=$2 AND image=$1)',
              [id, a.album, owner],
            );
            break;
          case 'member':
            await m.query(
              a.remove
                ? 'DELETE FROM gallery_member WHERE album=$1 AND image=$2'
                : 'INSERT INTO gallery_member VALUES($1,$2) ON CONFLICT DO NOTHING',
              [a.album, id],
            );
            break;
          case 'trash':
            await m.query('UPDATE gallery_item SET trashed=$2 WHERE image=$1', [
              id,
              a.restore ? null : new Date(),
            ]);
            break;
          case 'policy':
            await m.query('UPDATE gallery_item SET policy=$2 WHERE image=$1', [
              id,
              a.policy,
            ]);
            break;
          case 'share':
            if (current.mode === 'private' || a.policy.mode === 'private')
              throw Fail(FT.Permission, '不能分享私有图片');
            await m.query(
              'INSERT INTO gallery_link(image,policy,expires) VALUES($1,$2,$3)',
              [
                id,
                a.policy,
                a.hours ? new Date(Date.now() + a.hours * 3600000) : null,
              ],
            );
            break;
        }
      }
    });
  }
  async access(id: string, viewer: string, referer?: string, share?: string) {
    const [row] = await this.ds.query(
      `SELECT i.user_id,i.expires_at,t.trashed,t.policy,t.folder FROM e_image_backend i LEFT JOIN gallery_item t ON i.id=t.image
     WHERE i.id=$1 AND (i.expires_at IS NULL OR i.expires_at>now())`,
      [id],
    );
    if (!row || row.trashed) throw Fail(FT.NotFound, '图片不存在');
    let rule: Policy =
      row.policy ??
      inherited(row.folder ? await this.groups(row.user_id) : [], row.folder)
        .policy;
    if (share !== undefined) {
      if (
        typeof share !== 'string' ||
        !/^[0-9a-f-]{36}$/.test(share) ||
        rule.mode === 'private'
      )
        throw Fail(FT.NotFound, '链接无效');
      const [link] = await this.ds.query(
        'SELECT policy FROM gallery_link WHERE token::text=$1 AND image=$2 AND (expires IS NULL OR expires>now())',
        [share, id],
      );
      if (!link) throw Fail(FT.NotFound, '链接无效');
      rule = link.policy;
    } else if (viewer === row.user_id) return false;
    if (!permits(rule, referer)) throw Fail(FT.Permission, '不允许访问此图片');
    return rule.mode === 'public' && !share && !row.expires_at;
  }
}
