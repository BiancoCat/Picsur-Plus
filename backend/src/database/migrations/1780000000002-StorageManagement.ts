import { MigrationInterface, QueryRunner } from 'typeorm';
export class StorageManagement1780000000002 implements MigrationInterface {
  async up(q: QueryRunner) {
    // No external default means the built-in PostgreSQL store stays in use.
    await q.query(`ALTER TABLE gallery_store ADD COLUMN is_default boolean NOT NULL DEFAULT false;
    CREATE UNIQUE INDEX gallery_one_default ON gallery_store(is_default) WHERE is_default;
    CREATE INDEX gallery_object_storage ON gallery_object(storage);
    CREATE INDEX gallery_group_storage ON gallery_group(storage);`);
  }
  async down(q: QueryRunner) {
    await q.query(`DROP INDEX gallery_group_storage;DROP INDEX gallery_object_storage;
   ALTER TABLE gallery_store DROP COLUMN is_default;`);
  }
}
