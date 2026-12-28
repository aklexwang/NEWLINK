import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { BannerImageService } from './banner-image.service';
import { BannerVideoService } from './banner-video.service';

/** 움직이는 GIF (8장, 600x200) — __fixtures__/animated.gif */
function animatedGif(): Buffer {
  return readFileSync(join(__dirname, '__fixtures__', 'animated.gif'));
}

describe('배너 그림 손질', () => {
  const service = new BannerImageService(new BannerVideoService());

  it('그림·영상이 아닌 다른 파일은 막는다', async () => {
    await expect(service.prepare(Buffer.from('not an image'))).rejects.toThrow(
      /올릴 수 있어요/,
    );
  });

  it('빈 파일은 null', async () => {
    await expect(service.prepare(undefined)).resolves.toBeNull();
  });

  it('안 움직이는 그림은 올린 그대로 둔다', async () => {
    const png = await sharp({
      create: {
        width: 600,
        height: 200,
        channels: 3,
        background: { r: 1, g: 2, b: 3 },
      },
    })
      .png()
      .toBuffer();
    const out = await service.prepare(png);
    expect(out?.mime).toBe('image/png');
    expect(out?.data).toBe(png);
  });

  it('80MB 가 넘으면 막는다', async () => {
    const big = Buffer.alloc(81 * 1024 * 1024);
    big.set([0xff, 0xd8, 0xff], 0);
    await expect(service.prepare(big)).rejects.toThrow(/80MB/);
  }, 30000);

  it('1MB 가 넘는 안 움직이는 그림은 자동으로 줄인다', async () => {
    const big = await sharp({
      create: {
        width: 4000,
        height: 1400,
        channels: 3,
        noise: { type: 'gaussian', mean: 128, sigma: 60 },
      },
    })
      .png()
      .toBuffer();
    expect(big.length).toBeGreaterThan(1024 * 1024);
    const out = await service.prepare(big);
    expect(out!.data.length).toBeLessThanOrEqual(1024 * 1024);
  }, 60000);

  it('움직이는 GIF 는 움직이는 WebP 로 바꾸고 1MB 안에 맞춘다', async () => {
    const gif = animatedGif();
    const out = await service.prepare(gif);
    expect(out?.mime).toBe('image/webp');
    expect(out!.data.length).toBeLessThanOrEqual(1024 * 1024);
    const meta = await sharp(out!.data, { animated: true }).metadata();
    expect(meta.pages).toBeGreaterThan(1); // 움직임이 살아 있다
    expect(meta.width).toBeLessThanOrEqual(1200);
  }, 30000);
});
