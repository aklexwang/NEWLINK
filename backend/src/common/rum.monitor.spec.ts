import { normalizeDevice, recordRum, rumReport } from './rum.monitor';

describe('rum monitor', () => {
  it('normalizes telegram platforms', () => {
    expect(normalizeDevice('ios')).toBe('ios');
    expect(normalizeDevice('android')).toBe('android');
    expect(normalizeDevice('tdesktop')).toBe('desktop');
    expect(normalizeDevice('weba')).toBe('web');
  });
  it('aggregates timings and errors', () => {
    recordRum({ kind: 'feed_ready', ms: 1200, device: 'ios' });
    recordRum({ kind: 'feed_ready', ms: 4200, device: 'android' });
    recordRum({ kind: 'tg_open', ms: 800, device: 'ios' });
    recordRum({ kind: 'tg_open_timeout' });
    recordRum({
      kind: 'error',
      message: 'TypeError: x is undefined',
      path: '/?a=1',
    });
    recordRum({
      kind: 'error',
      message: 'TypeError: x is undefined',
      path: '/',
    });
    expect(recordRum({ kind: 'feed_ready', ms: -5 })).toBe(false);
    const r = rumReport();
    expect(r.feedReady.n).toBe(2);
    expect(r.feedReady.over3s).toBe(1);
    expect(r.tgOpen.timeouts).toBe(1);
    expect(r.errors[0].count).toBe(2);
  });
});
