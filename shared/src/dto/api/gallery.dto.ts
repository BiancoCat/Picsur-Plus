import { z } from 'zod';
import { createZodDto } from '../../util/create-zod-dto.js';

const id = z.string().uuid(),
  title = z.string().trim().min(1).max(80);
const provider = z.union([z.literal('db'), id]);
const domain = z
  .string()
  .toLowerCase()
  .trim()
  .max(253)
  .regex(/^(?:\*\.)?[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/);
export const policy = z.object({
  mode: z.enum(['public', 'allow', 'deny', 'private']),
  domains: z.array(domain).max(100),
  empty: z.boolean(),
});
export type Policy = z.infer<typeof policy>;
export const group = z.object({
  id,
  name: title,
  parent: id.nullable(),
  storage: provider.nullable(),
  format: z.enum(['native', 'original', 'webp', 'smart']).nullable(),
  policy: policy.nullable(),
});
export type Group = z.infer<typeof group>;
export const defaultPolicy: Policy = {
  mode: 'public',
  domains: [],
  empty: true,
};
export function inherited(
  groups: Group[],
  current: string | null,
  defaultStorage = 'db',
) {
  const chain: Group[] = [];
  while (current) {
    const found = groups.find((g) => g.id === current);
    if (!found || chain.includes(found))
      throw new Error('Invalid group hierarchy');
    chain.push(found);
    current = found.parent;
  }
  return {
    storage: chain.find((g) => g.storage)?.storage ?? defaultStorage,
    format: chain.find((g) => g.format)?.format ?? 'native',
    policy: chain.find((g) => g.policy)?.policy ?? defaultPolicy,
    path:
      chain
        .reverse()
        .map((g) => g.name)
        .join(' / ') || '未分组',
  };
}
const photo = z.object({
  id,
  name: z.string(),
  created: z.coerce.date(),
  expires: z.coerce.date().nullable(),
  folder: id.nullable(),
  trashed: z.coerce.date().nullable(),
  policy: policy.nullable(),
  storage: provider,
  bytes: z.number(),
  filetype: z.string(),
});
export type Photo = z.infer<typeof photo>;
const album = z.object({ id, name: title, items: z.array(id) });
const store = z.object({ id: z.string(), name: title, kind: z.string() });
const settings = z.object({
  folder: id.nullable(),
  dedup: z.boolean(),
  days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
});
const link = z.object({
  token: id,
  image: id,
  policy,
  expires: z.coerce.date().nullable(),
});
const data = z.object({
  photos: z.array(photo),
  groups: z.array(group),
  albums: z.array(album),
  stores: z.array(store),
  defaultStorage: provider,
  settings,
  links: z.array(link),
});
export class GalleryConfig extends createZodDto(
  data.pick({
    groups: true,
    stores: true,
    settings: true,
    defaultStorage: true,
  }),
) {}
export class GalleryData extends createZodDto(data) {}
const ids = z.array(id).min(1).max(100);
const action = z.discriminatedUnion('type', [
  group.extend({ type: z.literal('group'), id: id.optional() }),
  z.object({ type: z.literal('album'), name: title, ids: ids.optional() }),
  z.object({ type: z.literal('cover'), id, album: id }),
  z.object({ type: z.literal('member'), album: id, ids, remove: z.boolean() }),
  z.object({
    type: z.literal('move'),
    ids,
    folder: id.nullable(),
    migrate: z.boolean(),
    preserve: z.boolean(),
  }),
  z.object({ type: z.literal('trash'), ids, restore: z.boolean() }),
  z.object({ type: z.literal('policy'), id, policy: policy.nullable() }),
  z.object({
    type: z.literal('share'),
    id,
    policy,
    hours: z.number().int().min(0).max(8760),
  }),
  z.object({ type: z.literal('revoke'), token: id }),
  settings.extend({ type: z.literal('settings') }),
]);
export type GalleryAction = z.infer<typeof action>;
export class GalleryEdit extends createZodDto(z.object({ action })) {}
export class GalleryStore extends createZodDto(
  z.object({
    name: title,
    kind: z.enum(['local', 's3', 'webdav']),
    prefix: z
      .string()
      .trim()
      .max(100)
      .regex(/^[a-zA-Z0-9_-]+$/),
    endpoint: z.string().max(512),
    region: z.string().max(80).default(''),
    bucket: z.string().max(100).default(''),
    pathStyle: z.boolean().default(true),
    access: z.string().max(300),
    secret: z.string().max(512),
  }),
) {}
export class StoreLookup extends createZodDto(z.object({ id })) {}
export class StoreDetails extends createZodDto(
  GalleryStore.zodSchema
    .omit({ secret: true })
    .extend({ hasObjects: z.boolean() }),
) {}
const storeAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('default'), id: provider }),
  z.object({ type: z.literal('test'), id: provider }),
  z.object({
    type: z.literal('probe'),
    id: id.optional(),
    config: GalleryStore.zodSchema,
  }),
  z.object({ type: z.literal('update'), id, config: GalleryStore.zodSchema }),
  z.object({ type: z.literal('delete'), id }),
]);
export type StoreAction = z.infer<typeof storeAction>;
export class StoreOperation extends createZodDto(
  z.object({ action: storeAction }),
) {}
export class GalleryResult extends createZodDto(
  z.object({ ok: z.boolean() }),
) {}
