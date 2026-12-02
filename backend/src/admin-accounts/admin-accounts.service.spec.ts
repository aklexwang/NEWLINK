import {
  validateSubAdminPassword,
  validateSubAdminUsername,
} from './admin-accounts.service';

describe('sub admin validation', () => {
  it('lowercases and accepts simple ids', () => {
    expect(validateSubAdminUsername(' Staff_01 ', 'boss')).toBe('staff_01');
  });
  it('rejects owner name, short and odd ids', () => {
    expect(() => validateSubAdminUsername('Boss', 'boss')).toThrow();
    expect(() => validateSubAdminUsername('ab', 'boss')).toThrow();
    expect(() => validateSubAdminUsername('한글아이디', 'boss')).toThrow();
  });
  it('requires 8+ char passwords', () => {
    expect(() => validateSubAdminPassword('1234567')).toThrow();
    expect(validateSubAdminPassword('12345678')).toBe('12345678');
  });
});
