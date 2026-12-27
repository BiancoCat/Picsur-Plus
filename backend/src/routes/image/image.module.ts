import { Module } from '@nestjs/common';
import { UserDbModule } from '../../collections/user-db/user-db.module.js';
import { DecoratorsModule } from '../../decorators/decorators.module.js';
import { ImageManagerModule } from '../../managers/image/image-manager.module.js';
import { ImageManageController } from './image-manage.controller.js';
import { ImageController } from './image.controller.js';

import { ImageDBModule } from '../../collections/image-db/image-db.module.js';
import { GalleryController } from './gallery.controller.js';
@Module({
  imports: [ImageDBModule, ImageManagerModule, UserDbModule, DecoratorsModule],
  controllers: [GalleryController, ImageController, ImageManageController],
})
export class ImageModule {}
