import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  BadRequestException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { StoredImagesService } from '../stored-images/stored-images.service';
import {
  mediaTypeOf,
  NOTICE_IMAGE_MAX_BYTES,
  NOTICE_VIDEO_MAX_BYTES,
  sniffNoticeMime,
} from './notice-media.logic';
import { TelegramAdminGuard } from '../auth/telegram-admin.guard';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { NoticesService, type NoticeInput } from './notices.service';

/** 회원 공지 (로그인한 회원만) */
@Controller('notices')
@UseGuards(TelegramAuthGuard)
export class NoticesController {
  constructor(private readonly notices: NoticesService) {}

  @Get()
  list() {
    return this.notices.listPublic();
  }
}

@Controller('admin/notices')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminNoticesController {
  constructor(
    private readonly notices: NoticesService,
    private readonly images: StoredImagesService,
  ) {}

  /** 공지 첨부 올리기: 사진(JPG·PNG·GIF·WebP, 5MB) · 영상(MP4·WebM, 20MB) → {url,type} */
  @Post('media')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: NOTICE_VIDEO_MAX_BYTES + 1, files: 1 },
    }),
  )
  async upload(
    @UploadedFile()
    file?: {
      buffer?: Buffer;
      size?: number;
      mimetype?: string;
    },
  ) {
    const mime = sniffNoticeMime(file?.buffer);
    if (!file?.buffer || !mime)
      throw new BadRequestException(
        '사진(JPG·PNG·GIF·WebP)이나 영상(MP4·WebM)만 올릴 수 있어요.',
      );
    const type = mediaTypeOf(mime);
    const url = await this.images.save(
      'notice-media',
      {
        buffer: file.buffer,
        size: file.size ?? file.buffer.length,
        mimetype: mime,
      },
      type === 'video' ? NOTICE_VIDEO_MAX_BYTES : NOTICE_IMAGE_MAX_BYTES,
    );
    return { url, type };
  }

  @Get()
  list() {
    return this.notices.listAdmin();
  }

  @Post()
  create(@Body() body: NoticeInput) {
    return this.notices.create(body ?? {});
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: NoticeInput) {
    return this.notices.update(id, body ?? {});
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.notices.remove(id);
  }
}
