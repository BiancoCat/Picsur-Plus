import { Injectable } from '@nestjs/common';
import { DataSource, LessThan } from 'typeorm';
import { ImageEntryVariant } from 'picsur-shared/dist/dto/image-entry-variant.enum';
import { AsyncFailable, Fail, FT } from 'picsur-shared/dist/types/failable';
import { generateRandomString } from 'picsur-shared/dist/util/random';
import { EImageBackend } from '../../database/entities/images/image.entity.js';
import { EImageFileBackend } from '../../database/entities/images/image-file.entity.js';
import { EImageDerivativeBackend } from '../../database/entities/images/image-derivative.entity.js';
import { GalleryStorage } from './gallery-storage.service.js';

type FileData = { image: Buffer; filetype: string };
@Injectable()
export class ImageFileDBService {
  constructor(
    private ds: DataSource,
    private store: GalleryStorage,
  ) {}
  async upload(
    owner: string,
    name: string,
    withKey: boolean,
    folder: string | null,
    storage: string,
    master: FileData,
    original?: FileData,
  ) {
    return this.store.transaction(async (m) => {
      const item = m.create(EImageBackend, {
        user_id: owner,
        file_name: name,
        created: new Date(),
        delete_key: withKey ? generateRandomString(32) : undefined,
      });
      const img = await m.save(item);
      await m.query('INSERT INTO gallery_item(image,folder) VALUES($1,$2)', [
        img.id,
        folder,
      ]);
      await this.store.save(
        m,
        owner,
        storage,
        img.id,
        'master',
        master.filetype,
        master.image,
      );
      if (original)
        await this.store.save(
          m,
          owner,
          storage,
          img.id,
          'original',
          original.filetype,
          original.image,
        );
      if (!img.delete_key) delete img.delete_key;
      return img;
    });
  }
  private async object(image: string, variant: string) {
    const [row] = await this.ds.query(
      'SELECT f.filetype,o.storage,o.path,o.body FROM gallery_file f JOIN gallery_object o ON f.object_id=o.id WHERE image=$1 AND variant=$2',
      [image, variant],
    );
    if (!row) return null;
    return {
      filetype: row.filetype,
      data: await this.store.read(this.ds.manager, row),
    };
  }
  async getFile(
    image_id: string,
    variant: ImageEntryVariant,
  ): AsyncFailable<EImageFileBackend> {
    const file = await this.object(image_id, variant);
    if (file) return { ...file, image_id, variant };
    return (
      (await this.ds.manager.findOneBy(EImageFileBackend, {
        image_id,
        variant,
      })) ?? Fail(FT.NotFound, 'Image not found')
    );
  }
  async getFileTypes(
    imageId: string,
  ): AsyncFailable<Partial<Record<ImageEntryVariant, string>>> {
    const rows = await this.ds.query(
      `SELECT variant,filetype FROM e_image_file_backend WHERE image_id=$1
   UNION ALL SELECT variant,filetype FROM gallery_file WHERE image=$1 AND variant IN ('master','original')`,
      [imageId],
    );
    return Object.fromEntries(
      rows.map((f: { variant: string; filetype: string }) => [
        f.variant,
        f.filetype,
      ]),
    );
  }
  async addDerivative(
    image_id: string,
    key: string,
    filetype: string,
    data: Buffer,
  ): AsyncFailable<EImageDerivativeBackend> {
    try {
      await this.store.transaction(async (m) => {
        const [row] = await m.query(
          `SELECT i.user_id,coalesce(o.storage,'db') storage FROM e_image_backend i
     LEFT JOIN gallery_file f ON f.image=i.id AND f.variant='master' LEFT JOIN gallery_object o ON o.id=f.object_id
     WHERE i.id=$1 FOR UPDATE OF i`,
          [image_id],
        );
        if (row)
          await this.store.save(
            m,
            row.user_id,
            row.storage,
            image_id,
            key,
            filetype,
            data,
          );
      });
    } catch (e) {
      return Fail(FT.Database, e);
    }
    return { image_id, key, filetype, data, last_read: new Date() };
  }
  async getDerivative(
    image_id: string,
    key: string,
  ): AsyncFailable<EImageDerivativeBackend | null> {
    try {
      const found = await this.object(image_id, key);
      if (found) {
        await this.ds.query(
          "UPDATE gallery_file SET touched=now() WHERE image=$1 AND variant=$2 AND touched<now()-interval '1 day'",
          [image_id, key],
        );
        return { ...found, image_id, key, last_read: new Date() };
      }
      return this.ds.manager.findOneBy(EImageDerivativeBackend, {
        image_id,
        key,
      });
    } catch (e) {
      return Fail(FT.Database, e);
    }
  }
  async cleanupDerivatives(seconds: number): AsyncFailable<number> {
    try {
      const cutoff = new Date(Date.now() - seconds * 1000);
      const result = await this.ds.manager.delete(EImageDerivativeBackend, {
        last_read: LessThan(cutoff),
      });
      const [, count] = await this.ds.query(
        "DELETE FROM gallery_file WHERE variant NOT IN ('master','original') AND touched<$1",
        [cutoff],
      );
      return (result.affected ?? 0) + count;
    } catch (e) {
      return Fail(FT.Database, e);
    }
  }
}
