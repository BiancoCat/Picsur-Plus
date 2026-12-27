import { Injectable } from '@nestjs/common';
import {
  AnimFileType,
  FileType,
  ImageFileType,
  SupportedFileTypeCategory,
} from 'picsur-shared/dist/dto/mimes.dto';

import {
  AsyncFailable,
  Fail,
  FT,
  HasFailed,
} from 'picsur-shared/dist/types/failable';
import { ParseFileType } from 'picsur-shared/dist/util/parse-mime';
import { ImageConverterService } from './image-converter.service.js';
import { ImageResult } from './imageresult.js';

@Injectable()
export class ImageProcessorService {
  constructor(private readonly imageConverter: ImageConverterService) {}

  public async process(
    image: Buffer,
    filetype: FileType,
    format = 'native',
  ): AsyncFailable<ImageResult> {
    if (format === 'original') return { image, filetype: filetype.identifier };
    if (
      format !== 'native' &&
      filetype.category === SupportedFileTypeCategory.Image
    ) {
      const webp = ParseFileType(ImageFileType.WEBP);
      if (HasFailed(webp)) return webp;
      const converted = await this.imageConverter.convert(
        image,
        filetype,
        webp,
        {
          quality: 85,
          lossless:
            format === 'smart' && filetype.identifier === ImageFileType.PNG,
        },
      );
      if (HasFailed(converted)) return converted;
      if (format === 'smart' && converted.image.length > image.length) {
        const same = await this.imageConverter.convert(
          image,
          filetype,
          filetype,
          { lossless: true, quality: 95 },
        );
        if (!HasFailed(same) && same.image.length < converted.image.length)
          return same;
      }
      return converted;
    }
    if (filetype.category === SupportedFileTypeCategory.Image) {
      return await this.processStill(image, filetype);
    } else if (filetype.category === SupportedFileTypeCategory.Animation) {
      return await this.processAnimation(image, filetype);
    } else {
      return Fail(FT.SysValidation, 'Unsupported mime type');
    }
  }

  private async processStill(
    image: Buffer,
    filetype: FileType,
  ): AsyncFailable<ImageResult> {
    const outputFileType = ParseFileType(ImageFileType.QOI);
    if (HasFailed(outputFileType)) return outputFileType;

    return this.imageConverter.convert(image, filetype, outputFileType, {});
  }

  private async processAnimation(
    image: Buffer,
    filetype: FileType,
  ): AsyncFailable<ImageResult> {
    const outputFileType = ParseFileType(AnimFileType.WEBP);
    if (HasFailed(outputFileType)) return outputFileType;

    return this.imageConverter.convert(image, filetype, outputFileType, {
      lossless: true,
      effort: 0,
    });
  }
}
