import {
  normalizeRoute,
  recordRequest,
  slowReport,
} from './slow-request.monitor';

describe('slow request monitor', () => {
  it('groups ids', () => {
    expect(
      normalizeRoute(
        'get',
        '/api/admin/channels/0f114b08-6723-4e15-a94c-2584ef26ed1b/ips?x=1',
      ),
    ).toBe('GET /api/admin/channels/:id/ips');
    expect(normalizeRoute('GET', '/api/admin/users/visitors/123/ips')).toBe(
      'GET /api/admin/users/visitors/:n/ips',
    );
  });
  it('reports slow routes', () => {
    recordRequest('GET', '/api/slow', 3500);
    recordRequest('GET', '/api/fast', 50);
    const r = slowReport();
    expect(r.slow.map((s) => s.route)).toContain('GET /api/slow');
    expect(r.slow.map((s) => s.route)).not.toContain('GET /api/fast');
  });
});
