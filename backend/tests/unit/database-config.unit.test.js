import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => {
  const rawQuery = vi.fn();
  const client = { query: vi.fn(), release: vi.fn() };
  const connect = vi.fn();
  const listeners = new Map();
  let options;
  class Pool {
    constructor(value) { options = value; }
    query = rawQuery;
    connect = connect;
    on(event, callback) { listeners.set(event, callback); }
  }
  return { rawQuery, client, connect, listeners, Pool, options: () => options };
});
vi.mock('pg', () => ({ default: { Pool: state.Pool } }));
vi.mock('dotenv', () => ({ default: { config: vi.fn() } }));
import pool, { resolveSslConfig, resolvePoolMax, testDbConnection } from '../../src/config/db.js';
import { findRouteTarget } from '../../../gateway/src/routeMatcher.js';

beforeEach(() => {
  state.rawQuery.mockReset().mockResolvedValue({ rows: [{ id: 1 }] });
  state.connect.mockReset().mockResolvedValue(state.client);
  state.client.query.mockReset().mockResolvedValue({ rows: [{ current_database: 'wings_test' }] });
  state.client.release.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

test.each([
  [undefined, false], ['', false], ['postgresql://user:pass@localhost/test', false],
  ['postgresql://user:pass@127.0.0.1/test', false], ['postgresql://user:pass@[::1]/test', false],
  ['postgresql://user:pass@postgres/test', false], ['postgresql://user:pass@db.local/test', false],
  ['postgresql://user:pass@db.internal/test', false], ['postgresql://user:pass@10.1.1.1/test', false],
  ['postgresql://user:pass@192.168.1.1/test', false], ['postgresql://user:pass@172.16.1.1/test', false],
  ['postgresql://user:pass@db.example.com/test', true], ['postgresql://user:pass@db.example.com:6543/test', false],
  ['postgresql://user:pass@db.example.com/test?sslmode=disable', false],
  ['postgresql://user:pass@db.example.com/test?ssl=false', false], ['postgresql://user:pass@db.example.com/test?ssl=0', false],
  ['postgresql://user:pass@localhost/test?ssl=true', true], ['postgresql://user:pass@localhost/test?ssl=1', true],
  ...['require','verify-ca','verify-full','no-verify'].map(mode => [`postgresql://user:pass@localhost/test?sslmode=${mode}`, true]),
  ['broken localhost URL', false], ['broken 127.0.0.1 URL', false], ['broken host:6543', false],
  ['broken sslmode=disable', false], ['invalid remote URL', true],
])('SSL configuration for %s preserves explicit and local connection rules', (url, ssl) => {
  expect(resolveSslConfig(url)).toEqual(ssl ? { rejectUnauthorized: false } : false);
});
test.each([
  [undefined, undefined, 3], ['bad localhost URL', undefined, 10], ['bad remote URL', undefined, 3],
  ['postgresql://localhost/test', undefined, 10], ['postgresql://db.example.com/test', undefined, 3],
  ['postgresql://localhost/test', 20, 20], ['postgresql://localhost/test', '5', 5],
  ['postgresql://localhost/test', 0, 10], ['postgresql://db.example.com/test', -1, 3],
])('pool sizing for %s with override %s', (url, max, expected) => {
  expect(resolvePoolMax(url, max)).toBe(expected);
});
test.each(['ECONNRESET','EPIPE','57P01','08006','08003'])('query retries a disconnected PostgreSQL connection once: %s', async code => {
  state.rawQuery.mockRejectedValueOnce(Object.assign(new Error('disconnected'), { code }));
  expect(await pool.query('SELECT $1', [1])).toEqual({ rows: [{ id: 1 }] });
  expect(state.rawQuery).toHaveBeenCalledTimes(2);
  expect(state.rawQuery).toHaveBeenLastCalledWith('SELECT $1', [1]);
});
test.each(['ECONNRESET while reading','Connection terminated unexpectedly','Connection closed'])('query retries a recognized network message: %s', async message => {
  state.rawQuery.mockRejectedValueOnce(new Error(message));
  await expect(pool.query('SELECT 1')).resolves.toEqual({ rows: [{ id: 1 }] });
  expect(state.rawQuery).toHaveBeenCalledTimes(2);
});
test('SQL validation errors are returned immediately and repeated connection failures are not retried forever', async () => {
  state.rawQuery.mockRejectedValue(new Error('syntax error'));
  await expect(pool.query('INVALID SQL')).rejects.toThrow('syntax error');
  expect(state.rawQuery).toHaveBeenCalledTimes(1);
  state.rawQuery.mockClear().mockRejectedValue(Object.assign(new Error('closed'), { code: '08003' }));
  await expect(pool.query('SELECT 1')).rejects.toThrow('closed');
  expect(state.rawQuery).toHaveBeenCalledTimes(2);
});
test('connection smoke check releases a successful client and reports connection failure', async () => {
  expect(await testDbConnection()).toBe(true);expect(state.client.release).toHaveBeenCalledOnce();
  state.connect.mockRejectedValue(new Error('unavailable'));expect(await testDbConnection()).toBe(false);
  state.listeners.get('error')(new Error('idle connection closed'));expect(console.warn).toHaveBeenCalled();
  expect(state.options()).toMatchObject({ connectionTimeoutMillis: 5000, keepAlive: true });
});
test.each(['/api/posts','/api/posts/1','/api/posts?limit=2'])('gateway matches exact route boundaries for %s', path => {
  const route = { prefix: '/api/posts', target: 'posts' };
  expect(findRouteTarget(path, [route])).toBe(route);
  expect(findRouteTarget('/api/postscript', [route])).toBeNull();
});
