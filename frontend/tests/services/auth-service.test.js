// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, test, vi } from 'vitest';
import { authService as auth } from '../../src/services/authService';

const token = (exp) => `header.${btoa(JSON.stringify({ exp }))}.signature`;
const validToken = () => token(Math.floor(Date.now() / 1000) + 3600);
const account = { id: 'u1', full_name: 'Nguyễn An', email: 'an@example.com', role: 'ADMIN', avatar_url: '/avatar.png' };
const registration = { termsAccepted: true, fullName: 'Nguyễn An', email: 'an@example.com', phone: '0912345678', password: 'Password123', confirmPassword: 'Password123' };
const response = (body, ok = true, status = 200) => ({ ok, status, text: async () => typeof body === 'string' ? body : JSON.stringify(body), json: async () => body });

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ success: true })));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Auth session and account history', () => {
  test.each([null, '', token(1)])('clears an absent or expired session (%s)', (jwt) => {
    if (jwt !== null) localStorage.setItem('nexussocial_token', jwt);
    localStorage.setItem('nexussocial_current_user', JSON.stringify(account));
    localStorage.setItem('nexussocial_user', JSON.stringify(account));
    expect(auth.getCurrentUser()).toBeNull();
    expect(auth.getToken()).toBeNull();
    expect(localStorage.getItem('nexussocial_user')).toBeNull();
  });
  test('loads, updates and logs out a valid session', () => {
    const jwt = validToken();
    localStorage.setItem('nexussocial_token', jwt);
    localStorage.setItem('nexussocial_current_user', JSON.stringify(account));
    expect(auth.getToken()).toBe(jwt);
    expect(auth.getCurrentUser()).toEqual(account);
    expect(auth.updateCurrentUser({ full_name: 'Tên mới' })).toMatchObject({ full_name: 'Tên mới' });
    expect(JSON.parse(localStorage.getItem('nexussocial_current_user')).full_name).toBe('Tên mới');
    auth.logout();
    expect(auth.getCurrentUser()).toBeNull();
    expect(fetch).toHaveBeenCalledWith('/api/v1/auth/logout', { method: 'POST' });
  });
  test('corrupt storage does not crash session/history screens', () => {
    localStorage.setItem('nexussocial_token', validToken());
    localStorage.setItem('nexussocial_current_user', '{');
    localStorage.setItem('nexussocial_saved_accounts', '{');
    expect(auth.getCurrentUser()).toBeNull();
    expect(auth.getSavedAccounts()).toEqual([]);
    expect(auth.removeSavedAccount('unknown')).toEqual([]);
    expect(auth.updateCurrentUser({ name: 'An' })).toEqual({ name: 'An' });
  });
  test('deduplicates history, keeps the five latest accounts and removes one', () => {
    for (let i = 0; i < 7; i++) auth.saveAccountToHistory({ ...account, email: `u${i}@test.vn` }, `u${i}`);
    auth.saveAccountToHistory({ ...account, email: 'u6@test.vn', name: 'Last', full_name: '' }, 'u6');
    expect(auth.getSavedAccounts()).toHaveLength(5);
    expect(auth.getSavedAccounts()[0]).toMatchObject({ identifier: 'u6', name: 'Last' });
    expect(auth.removeSavedAccount('u6')).toHaveLength(4);
    auth.saveAccountToHistory({ name: 'No avatar', email: 'new@test.vn' }, '0912345678');
    expect(auth.getSavedAccounts()[0].avatar).toMatch(/^https:/);
  });
  test('verifies the current token and clears expired cooldown fields', async () => {
    localStorage.setItem('nexussocial_token', validToken());
    fetch.mockResolvedValue(response({ ...account, status: 'cooldown', cooldown_until: '2000-01-01', cooldown_reason: 'old' }));
    expect(await auth.verifySession()).toMatchObject({ name: account.full_name, isAdmin: true, status: 'active', cooldown_until: null, cooldown_reason: null });
    fetch.mockResolvedValue(response({ ...account, role: 'USER', cooldownUntil: '2099-01-01', banned_until: '2099-01-02', ban_reason: 'test' }));
    expect(await auth.verifySession()).toMatchObject({ isAdmin: false, cooldown_until: '2099-01-01', banned_until: '2099-01-02' });
  });
  test('an old verification response cannot overwrite a new login', async () => {
    localStorage.setItem('nexussocial_token', 'new.token.sig');
    fetch.mockResolvedValue(response(account));
    expect(await auth.verifySession('old.token.sig')).toBeNull();
    expect(localStorage.getItem('nexussocial_current_user')).toBeNull();
    fetch.mockResolvedValue(response({}, false, 401));
    expect(await auth.verifySession('old.token.sig')).toBeNull();
    expect(auth.getToken()).toBe('new.token.sig');
  });
  test('rejects unauthorized sessions and preserves an offline cached user', async () => {
    localStorage.setItem('nexussocial_token', validToken());
    localStorage.setItem('nexussocial_current_user', JSON.stringify(account));
    fetch.mockRejectedValue(new TypeError('offline'));
    expect(await auth.verifySession()).toEqual(account);
    fetch.mockResolvedValue(response({}, false, 401));
    expect(await auth.verifySession()).toBeNull();
    expect(auth.getToken()).toBeNull();
    expect(await auth.verifySession()).toBeNull();
  });
  test('reports server health and handles connection failure', async () => {
    expect(await auth.checkHealth()).toBe(true);
    fetch.mockResolvedValue(response({}, false, 503));
    expect(await auth.checkHealth()).toBe(false);
    fetch.mockRejectedValue(new TypeError('offline'));
    expect(await auth.checkHealth()).toBe(false);
  });
});

describe('Login and registration validation', () => {
  test('normalizes credentials, saves the returned identity and token', async () => {
    const jwt = validToken();
    fetch.mockResolvedValue(response({ user: account, access_token: jwt }));
    const result = await auth.login(' an@example.com ', ' Password123 ');
    expect(result).toMatchObject({ token: jwt, user: { name: account.full_name, avatar: account.avatar_url, isAdmin: true } });
    expect(auth.getCurrentUser().id).toBe('u1');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ identifier: account.email, password: 'Password123' });
  });
  test.each([['', 'password'], ['an@example.com', ' ']])('rejects missing credentials before sending a request', async (id, password) => {
    await expect(auth.login(id, password)).rejects.toThrow('đầy đủ');
    expect(fetch).not.toHaveBeenCalled();
  });
  test.each([{ detail: 'Tài khoản bị khóa' }, { message: 'Sai mật khẩu' }, 'bad gateway', {}])('propagates login errors without creating a session: %j', async (body) => {
    fetch.mockResolvedValue(response(body, false, 403));
    await expect(auth.login('an@example.com', 'Password123')).rejects.toThrow();
    expect(auth.getCurrentUser()).toBeNull();
  });
  test('retries a transient network failure once', async () => {
    vi.useFakeTimers();
    fetch.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(response({ user: account, access_token: validToken() }));
    const pending = auth.login('an@example.com', 'Password123');
    await vi.advanceTimersByTimeAsync(1500);
    expect((await pending).user.id).toBe('u1');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  test('shows an actionable error after network retries are exhausted', async () => {
    fetch.mockRejectedValue(new DOMException('timeout', 'AbortError'));
    await expect(auth.login('an@example.com', 'Password123', 0)).rejects.toThrow('Máy chủ');
  });
  test.each([
    [{ fullName: '' }, 'đầy đủ'], [{ fullName: 'An' }, '3 - 30'], [{ fullName: 'A'.repeat(31) }, '3 - 30'],
    [{ email: 'not-an-email' }, 'Email'], [{ phone: '0123456789' }, 'điện thoại'],
    [{ password: 'Abc1234' }, '8 kí tự'], [{ password: 'abcdef12' }, 'hoa, thường'],
    [{ password: 'ABCDEF12' }, 'hoa, thường'], [{ password: 'Abcdefgh' }, 'hoa, thường'],
    [{ confirmPassword: 'Other123' }, 'không khớp'],
  ])('rejects invalid registration %j', async (fields, message) => {
    await expect(auth.register({ ...registration, ...fields })).rejects.toThrow(message);
    expect(fetch).not.toHaveBeenCalled();
  });
  test.each([3, 30])('accepts the name boundary length %i', async (length) => {
    expect(await auth.register({ ...registration, fullName: 'A'.repeat(length) })).toEqual({ success: true });
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ full_name: 'A'.repeat(length), confirm_password: registration.password });
  });
  test('propagates registration validation and network errors', async () => {
    fetch.mockResolvedValue(response({ detail: 'Email đã tồn tại' }, false, 409));
    await expect(auth.register(registration)).rejects.toThrow('Email đã tồn tại');
    fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(auth.register(registration)).rejects.toThrow('Máy chủ');
  });
});

describe('OTP and password recovery', () => {
  const operations = [
    ['verifyEmail', [' an@example.com ', ' 123456 '], '/verify-email', { email: 'an@example.com', otp: '123456' }],
    ['resendVerificationOtp', [' an@example.com '], '/resend-verification-otp', { email: 'an@example.com' }],
    ['forgotPassword', [' 0912345678 '], '/forgot-password', { identifier: '0912345678' }],
    ['verifyResetOtp', [' an@example.com ', ' 123456 '], '/verify-reset-otp', { identifier: 'an@example.com', otp: '123456' }],
    ['resetPassword', [' an@example.com ', ' 123456 ', 'Password123', 'Password123'], '/reset-password', { identifier: 'an@example.com', otp: '123456', new_password: 'Password123', confirm_password: 'Password123' }],
  ];
  test.each(operations)('%s sends normalized input and propagates server/network errors', async (name, args, path, body) => {
    expect(await auth[name](...args)).toEqual({ success: true });
    expect(fetch).toHaveBeenLastCalledWith(`/api/v1/auth${path}`, expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }));
    fetch.mockResolvedValue(response({ detail: 'OTP không hợp lệ' }, false, 400));
    await expect(auth[name](...args)).rejects.toThrow('OTP không hợp lệ');
    fetch.mockRejectedValue(new TypeError('NetworkError'));
    await expect(auth[name](...args)).rejects.toThrow('Máy chủ');
    fetch.mockResolvedValue(response({}, false, 400));
    await expect(auth[name](...args)).rejects.toThrow();
  });
  test.each([
    ['verifyEmail', ['', '123456']], ['verifyEmail', ['a@b.vn', '123']], ['resendVerificationOtp', [' ']],
    ['forgotPassword', ['']], ['verifyResetOtp', ['', '123456']], ['verifyResetOtp', ['a', '']],
    ['resetPassword', ['', '123456', 'Password123', 'Password123']], ['resetPassword', ['a', '123', 'Password123', 'Password123']],
    ['resetPassword', ['a', '123456', 'short', 'short']], ['resetPassword', ['a', '123456', 'abcdefgh', 'abcdefgh']],
    ['resetPassword', ['a', '123456', 'Password123', 'Different123']],
  ])('%s rejects invalid input %j without a request', async (name, args) => {
    await expect(auth[name](...args)).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
});
