import { LinkImageService } from './link-image.service';

describe('LinkImageService signing', () => {
  const svc = new LinkImageService();
  it('signs https urls and verifies them', () => {
    const url = 'https://i1.ruliweb.com/img/a.jpg';
    const p = svc.proxied(url);
    expect(p.startsWith('/api/media/link-image?u=')).toBe(true);
    const q = new URLSearchParams(p.split('?')[1]);
    expect(q.get('u')).toBe(url);
    expect(svc.verify(url, q.get('s')!)).toBe(true);
    expect(svc.verify('https://evil.example/x.jpg', q.get('s')!)).toBe(false);
    expect(svc.verify(url, 'bad')).toBe(false);
  });
  it('leaves non-https alone', () => {
    expect(svc.proxied('/api/media/x.jpg')).toBe('/api/media/x.jpg');
    expect(svc.proxied(null)).toBe('');
  });
});
