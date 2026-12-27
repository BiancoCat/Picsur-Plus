import { MigrationInterface, QueryRunner } from 'typeorm';

// Separate tables keep existing images and bytea columns readable until explicitly moved.
export class Gallery1780000000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
   CREATE TABLE gallery_store (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), name text NOT NULL, kind text NOT NULL, config text NOT NULL
   );
   CREATE TABLE gallery_settings (
    owner uuid PRIMARY KEY, dedup boolean NOT NULL DEFAULT true, days int NOT NULL DEFAULT 30
   );
   CREATE TABLE gallery_group (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), owner uuid NOT NULL, name text NOT NULL,
    parent uuid REFERENCES gallery_group(id), storage text, format text, policy jsonb
   );
   CREATE INDEX ON gallery_group(owner);
   CREATE TABLE gallery_item (
    image uuid PRIMARY KEY REFERENCES e_image_backend(id) ON DELETE CASCADE,
    folder uuid REFERENCES gallery_group(id), policy jsonb, trashed timestamptz
   );
   CREATE TABLE gallery_album (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), owner uuid NOT NULL, name text NOT NULL
   );
   CREATE TABLE gallery_member (
    album uuid REFERENCES gallery_album(id) ON DELETE CASCADE,
    image uuid REFERENCES e_image_backend(id) ON DELETE CASCADE,
    PRIMARY KEY(album,image)
   );
   CREATE TABLE gallery_link (
    token uuid PRIMARY KEY DEFAULT uuid_generate_v4(), image uuid NOT NULL REFERENCES e_image_backend(id) ON DELETE CASCADE,
    policy jsonb NOT NULL, expires timestamptz
   );
   CREATE INDEX ON gallery_link(image);
   CREATE TABLE gallery_object (
    id uuid PRIMARY KEY, owner uuid NOT NULL, storage text NOT NULL, digest text NOT NULL,
    bytes int NOT NULL, path text NOT NULL, body bytea, created timestamptz NOT NULL DEFAULT now(),
    UNIQUE(owner,storage,digest)
   );
   CREATE TABLE gallery_file (
    image uuid REFERENCES e_image_backend(id) ON DELETE CASCADE, variant text, filetype text NOT NULL,
    object_id uuid NOT NULL REFERENCES gallery_object(id), touched timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(image,variant)
   );
   CREATE INDEX ON gallery_file(object_id);
  `);
  }
  async down(q: QueryRunner) {
    await q.query(`DO $$ BEGIN IF EXISTS(SELECT 1 FROM gallery_object) OR EXISTS(SELECT 1 FROM gallery_item)
    OR EXISTS(SELECT 1 FROM gallery_group) OR EXISTS(SELECT 1 FROM gallery_store) OR EXISTS(SELECT 1 FROM gallery_album)
    OR EXISTS(SELECT 1 FROM gallery_link) OR EXISTS(SELECT 1 FROM gallery_settings)
    THEN RAISE EXCEPTION 'Gallery is in use. Restore the pre-upgrade backup instead.'; END IF; END $$;`);
    await q.query(
      'DROP TABLE gallery_file, gallery_object, gallery_link, gallery_member, gallery_album, gallery_item, gallery_group, gallery_settings, gallery_store',
    );
  }
}
