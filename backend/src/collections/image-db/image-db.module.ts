import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EImageDerivativeBackend } from '../../database/entities/images/image-derivative.entity.js';
import { EImageFileBackend } from '../../database/entities/images/image-file.entity.js';
import { EImageBackend } from '../../database/entities/images/image.entity.js';
import { ImageDBService } from './image-db.service.js';
import { ImageFileDBService } from './image-file-db.service.js';

import { GalleryService } from './gallery.service.js';
import { GalleryStorage } from './gallery-storage.service.js';
import { ConfigModule } from '@nestjs/config';
@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([
      EImageBackend,
      EImageFileBackend,
      EImageDerivativeBackend,
    ]),
  ],
  providers: [
    GalleryService,
    GalleryStorage,
    ImageDBService,
    ImageFileDBService,
  ],
  exports: [GalleryService, GalleryStorage, ImageDBService, ImageFileDBService],
})
export class ImageDBModule {}
