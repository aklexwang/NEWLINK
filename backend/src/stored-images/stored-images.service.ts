import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { StoredImage } from './stored-image.entity';

export const STORED_IMAGE_PREFIX = '/api/images/';
export const STORED_IMAGE_MAX_BYTES = 512 * 1024;
/** 홍보 움직이는 이미지(MP4)는 조금 더 크게 */
export const PROMO_MEDIA_MAX_BYTES = 3 * 1024 * 1024;

@Injectable()
export class StoredImagesService {
  constructor(
    @InjectRepository(StoredImage)
    private readonly repo: Repository<StoredImage>,
  ) {}

  /** 저장하고 화면에서 쓸 주소(/api/images/<id>)를 돌려준다 */
  async save(
    kind: 'category-icon' | 'channel-avatar' | 'promo-image' | 'notice-media',
    file: { buffer?: Buffer; mimetype?: string; size?: number } | undefined,
    maxBytes?: number,
  ): Promise<string> {
    if (!file?.buffer || !file.size) {
      throw new BadRequestException('이미지 파일을 선택해 주세요.');
    }
    const max =
      maxBytes ??
      (kind === 'promo-image' ? PROMO_MEDIA_MAX_BYTES : STORED_IMAGE_MAX_BYTES);
    if (file.size > max) {
      throw new BadRequestException(
        max >= 1024 * 1024
          ? `파일은 ${Math.round(max / 1024 / 1024)}MB 이하만 올릴 수 있습니다.`
          : `이미지는 ${Math.round(max / 1024)}KB 이하만 올릴 수 있습니다.`,
      );
    }
    const id = randomUUID();
    await this.repo.insert({
      id,
      kind,
      mime: (file.mimetype ?? 'image/png').slice(0, 40),
      data: file.buffer,
    });
    return `${STORED_IMAGE_PREFIX}${id}`;
  }

  async read(id: string): Promise<{ mime: string; data: Buffer }> {
    const row = await this.repo
      .createQueryBuilder('i')
      .addSelect('i.data')
      .where('i.id = :id', { id })
      .getOne();
    if (!row) throw new NotFoundException('이미지를 찾을 수 없습니다.');
    return { mime: row.mime, data: Buffer.from(row.data) };
  }
}
