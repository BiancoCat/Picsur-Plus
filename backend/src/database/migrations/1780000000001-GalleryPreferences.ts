import { MigrationInterface, QueryRunner } from 'typeorm';
export class GalleryPreferences1780000000001 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`ALTER TABLE gallery_album ADD cover uuid REFERENCES e_image_backend(id) ON DELETE SET NULL;
   ALTER TABLE gallery_settings ADD folder uuid REFERENCES gallery_group(id) ON DELETE SET NULL;`);
  }
  async down(q: QueryRunner) {
    await q.query(
      'ALTER TABLE gallery_settings DROP COLUMN folder; ALTER TABLE gallery_album DROP COLUMN cover;',
    );
  }
}
