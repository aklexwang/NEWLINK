"""TeleLink 홍보 움직이는 이미지 3종 (1200x630, 4초 반복, MP4)"""
import math, os, random, subprocess, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H = 1200, 630
FPS = 30
SEC = 4
N = FPS * SEC
OUT = os.path.dirname(os.path.abspath(__file__))
BLACK = '/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc'
BOLD = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'


def font(path, size):
    return ImageFont.truetype(path, size, index=1)  # KR


DESIGNS = {
    'p1': dict(
        bg=[(0, 70, 255), (120, 30, 255), (255, 0, 170)],
        accent=(255, 230, 0), cta_bg=(255, 230, 0), cta_fg=(20, 10, 60),
        top='텔레그램 방 찾을 땐,', head='TeleLink!',
        sub='한국 채널·그룹 · 카테고리 · 랭킹 · 게시글 검색',
        chips=['카테고리별', '급상승', '게시글 검색', '무료'],
        cta='TeleLink 열기 →', dark=False,
    ),
    'p2': dict(
        bg=[(255, 0, 90), (255, 70, 0), (255, 170, 0)],
        accent=(255, 255, 255), cta_bg=(255, 255, 255), cta_fg=(230, 0, 70),
        top='내 채널·그룹 홍보,', head='무료 등록!',
        sub='등록비·광고비 없이 TeleLink에 노출',
        chips=['무료 등록', '카테고리 노출', '랭킹·급상승'],
        cta='지금 등록하기 →', dark=False,
    ),
    'p3': dict(
        bg=[(5, 5, 20), (10, 20, 60), (0, 40, 70)],
        accent=(0, 255, 170), cta_bg=(0, 255, 170), cta_fg=(5, 20, 30),
        top='볼 만한 텔레그램 방,', head='한눈에 쏙!',
        sub='경제 · 코인 · 뉴스 · 커뮤니티 · 구인구직',
        chips=['카테고리', '급상승', '글 내용 검색'],
        cta='TeleLink 열기 →', dark=True,
    ),
}


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(cols, phase):
    """대각선 3색 그라데이션, 색이 천천히 흐름(4초에 한 바퀴)"""
    small = Image.new('RGB', (120, 63))
    px = small.load()
    for y in range(63):
        for x in range(120):
            t = (x / 120 * 0.75 + y / 63 * 0.25)
            t = min(0.999, max(0.0, t + 0.12 * math.sin(2 * math.pi * phase + x / 40)))
            t2 = t * 2
            c = lerp(cols[0], cols[1], t2) if t2 < 1 else lerp(cols[1], cols[2], t2 - 1)
            px[x, y] = c
    return small.resize((W, H), Image.BICUBIC)


def glow(img, cx, cy, r, color, alpha):
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=color + (alpha,))
    layer = layer.filter(ImageFilter.GaussianBlur(r * 0.45))
    img.alpha_composite(layer)


def plane(d, cx, cy, s, color):
    """텔레그램 종이비행기"""
    pts = [(-0.55, -0.05), (0.5, -0.45), (0.3, 0.45), (0.05, 0.15), (-0.1, 0.4), (-0.12, 0.08)]
    d.polygon([(cx + x * s, cy + y * s) for x, y in pts], fill=color)
    d.polygon([(cx + x * s, cy + y * s) for x, y in [(-0.12, 0.08), (0.5, -0.45), (0.05, 0.15)]],
              fill=tuple(max(0, c - 40) for c in color))


def rounded(d, box, r, fill):
    d.rounded_rectangle(box, r, fill=fill)


def frame(cfg, i, sparkles):
    ph = i / N
    s = 2 * math.pi * ph
    img = gradient(cfg['bg'], ph).convert('RGBA')
    # 움직이는 빛 덩어리
    glow(img, int(860 + 80 * math.cos(s)), int(300 + 60 * math.sin(s)), 260, cfg['accent'] if cfg['dark'] else (255, 255, 255), 70)
    glow(img, int(200 + 60 * math.sin(s)), int(560 + 40 * math.cos(s)), 220, (255, 255, 255), 35)

    d = ImageDraw.Draw(img)
    # 반짝이
    for (x, y, p, r) in sparkles:
        a = (math.sin(s * 2 + p) + 1) / 2
        if a < 0.35:
            continue
        rr = r * a
        col = (255, 255, 255, int(255 * a))
        d.line((x - rr, y, x + rr, y), fill=col, width=2)
        d.line((x, y - rr, x, y + rr), fill=col, width=2)

    # 오른쪽 큰 원 + 비행기(둥실 + 원 맥박)
    cx, cy = 905, 300 + int(14 * math.sin(s * 2))
    pulse = 1 + 0.06 * math.sin(s * 2)
    for k, alpha in [(1.55, 40), (1.3, 70)]:
        rr = int(150 * pulse * k)
        ring = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(ring).ellipse((cx - rr, cy - rr, cx + rr, cy + rr), outline=(255, 255, 255, alpha), width=4)
        img.alpha_composite(ring)
    r0 = int(150 * pulse)
    circle_fill = cfg['accent'] if cfg['dark'] else (255, 255, 255)
    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).ellipse((cx - r0, cy - r0 + 18, cx + r0, cy + r0 + 18), fill=(0, 0, 0, 90))
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(18)))
    d = ImageDraw.Draw(img)
    d.ellipse((cx - r0, cy - r0, cx + r0, cy + r0), fill=circle_fill)
    plane_col = cfg['bg'][1] if not cfg['dark'] else (5, 20, 40)
    plane(d, cx + 6, cy + 4, 190 * pulse, plane_col)

    # 로고
    d.text((70, 52), 'TeleLink', font=font(BLACK, 40), fill=(255, 255, 255))
    lw = d.textlength('TeleLink', font=font(BLACK, 40))
    d.ellipse((70 + lw + 10, 66, 70 + lw + 26, 82), fill=cfg['accent'])

    # 제목 2줄 (두 번째 줄 강조색 + 빛 지나감)
    d.text((70, 130), cfg['top'], font=font(BLACK, 62), fill=(255, 255, 255))
    hf = font(BLACK, 104)
    head_y = 205
    d.text((66, head_y), cfg['head'], font=hf, fill=cfg['accent'])
    # 빛 훑기(1초 동안, 4초마다)
    t = (ph * 4) % 4  # 0..4
    if t < 1.2:
        hw = int(d.textlength(cfg['head'], font=hf)) + 20
        mask = Image.new('L', (W, H), 0)
        ImageDraw.Draw(mask).text((66, head_y), cfg['head'], font=hf, fill=255)
        band = Image.new('L', (W, H), 0)
        bx = int(40 + (hw + 160) * (t / 1.2)) - 80
        ImageDraw.Draw(band).polygon([(bx, 0), (bx + 70, 0), (bx + 10, H), (bx - 60, H)], fill=200)
        band = band.filter(ImageFilter.GaussianBlur(10))
        from PIL import ImageChops
        m = ImageChops.multiply(mask, band)
        white = Image.new('RGBA', (W, H), (255, 255, 255, 255))
        img.paste(white, (0, 0), m)
        d = ImageDraw.Draw(img)

    d.text((72, 350), cfg['sub'], font=font(BOLD, 30), fill=(255, 255, 255))

    # 칩(반투명 바탕은 따로 겹쳐 그림)
    x = 72
    cf = font(BOLD, 24)
    chip_layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    cd = ImageDraw.Draw(chip_layer)
    pos = []
    for c in cfg['chips']:
        w = d.textlength(c, font=cf) + 36
        cd.rounded_rectangle((x, 408, x + w, 456), 24, fill=(255, 255, 255, 55), outline=(255, 255, 255, 150), width=2)
        pos.append((x, c))
        x += w + 12
    img.alpha_composite(chip_layer)
    d = ImageDraw.Draw(img)
    for x, c in pos:
        d.text((x + 18, 414), c, font=cf, fill=(255, 255, 255))

    # CTA 버튼(맥박)
    bf = font(BLACK, 34)
    bw = d.textlength(cfg['cta'], font=bf) + 70
    sc = 1 + 0.05 * max(0, math.sin(s * 2))
    bx0, by0 = 72, 498
    bw2, bh2 = bw * sc, 76 * sc
    oy = (bh2 - 76) / 2
    glowb = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glowb).rounded_rectangle((bx0 - 6, by0 - oy - 6, bx0 + bw2 + 6, by0 + bh2 - oy + 6), 46, fill=cfg['cta_bg'] + (110,))
    img.alpha_composite(glowb.filter(ImageFilter.GaussianBlur(14)))
    d = ImageDraw.Draw(img)
    rounded(d, (bx0, by0 - oy, bx0 + bw2, by0 + bh2 - oy), 40, cfg['cta_bg'])
    d.text((bx0 + (bw2 - (bw - 70)) / 2, by0 - oy + (bh2 - 48) / 2), cfg['cta'], font=bf, fill=cfg['cta_fg'])
    return img.convert('RGB')


def make(key):
    cfg = DESIGNS[key]
    rnd = random.Random(key)
    sparkles = []
    while len(sparkles) < 24:
        x, y = rnd.randint(40, 1160), rnd.randint(20, 610)
        if x < 700 and 40 < y < 600:  # 글자 위에는 반짝이 안 둠
            continue
        sparkles.append((x, y, rnd.random() * 6.28, rnd.randint(6, 14)))
    fdir = os.path.join(OUT, key)
    os.makedirs(fdir, exist_ok=True)
    for i in range(N):
        frame(cfg, i, sparkles).save(os.path.join(fdir, f'{i:04d}.png'))
    mp4 = os.path.join(OUT, f'{key}.mp4')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS), '-i', os.path.join(fdir, '%04d.png'),
                    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-an',
                    '-movflags', '+faststart', mp4], check=True)
    frame(cfg, 10, sparkles).save(os.path.join(OUT, f'{key}-still.png'))
    print(key, os.path.getsize(mp4))


if __name__ == '__main__':
    for k in (sys.argv[1:] or DESIGNS):
        make(k)
