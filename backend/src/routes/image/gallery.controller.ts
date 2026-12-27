import { Body, Controller, Get, Post } from '@nestjs/common';
import {
  GalleryConfig,
  GalleryData,
  GalleryEdit,
  GalleryResult,
  GalleryStore,
  StoreDetails,
  StoreLookup,
  StoreOperation,
} from 'picsur-shared/dist/dto/api/gallery.dto';
import { GalleryService } from '../../collections/image-db/gallery.service.js';
import { GalleryStorage } from '../../collections/image-db/gallery-storage.service.js';
import { RequiredPermissions } from '../../decorators/permissions.decorator.js';
import { ReqUserID } from '../../decorators/request-user.decorator.js';
import { Returns } from '../../decorators/returns.decorator.js';
import { Permission } from '../../models/constants/permissions.const.js';

@Controller('api/gallery')
@RequiredPermissions(Permission.ImageManage)
export class GalleryController {
  constructor(
    private gallery: GalleryService,
    private storage: GalleryStorage,
  ) {}
  @Get('config')
  @Returns(GalleryConfig)
  config(@ReqUserID() user: string) {
    return this.gallery.config(user);
  }
  @Get()
  @Returns(GalleryData)
  data(@ReqUserID() user: string) {
    return this.gallery.data(user);
  }
  @Post('edit')
  @Returns(GalleryResult)
  async edit(@ReqUserID() user: string, @Body() body: GalleryEdit) {
    await this.gallery.edit(user, body.action);
    return { ok: true };
  }
  @Post('storage/details')
  @RequiredPermissions(Permission.SysPrefAdmin)
  @Returns(StoreDetails)
  details(@Body() lookup: StoreLookup) {
    return this.storage.details(lookup.id);
  }
  @Post('storage/manage')
  @RequiredPermissions(Permission.SysPrefAdmin)
  @Returns(GalleryResult)
  async manageStore(@Body() body: StoreOperation) {
    await this.storage.manage(body.action);
    return { ok: true };
  }
  @Post('storage')
  @RequiredPermissions(Permission.SysPrefAdmin)
  @Returns(GalleryResult)
  async addStore(@Body() config: GalleryStore) {
    await this.storage.add(config);
    return { ok: true };
  }
}
