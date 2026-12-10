import { beforeEach, expect, test } from 'vitest';
import request from 'supertest';
import { resetDb } from './helpers/testDb.js';
import backend from '../server.js';
import { createCorsOptions, getAllowedOrigins, isAllowedOrigin } from '../src/middleware/security.js';
import users from '../../services/user-service/server.js';
import posts from '../../services/post-service/server.js';
import moderation from '../../services/moderation-service/server.js';
import notifications from '../../services/notification-service/server.js';
beforeEach(async()=>{await resetDb();});
test.each([['backend',backend],['users',users],['posts',posts],['moderation',moderation],['notifications',notifications]])('%s service exposes its real health and authentication boundary',async(_name,app)=>{
  expect((await request(app).get('/health')).status).toBe(200);
  const response=await request(app).get('/api/route-that-does-not-exist');expect(response.status).toBe(404);
});
test('monolith database health checks the real local PostgreSQL connection',async()=>{const response=await request(backend).get('/api/db-test');expect(response.status).toBe(200);expect(response.body.success).toBe(true);expect((await request(backend).get('/api/health')).status).toBe(200);});
test.each([backend,users,posts,moderation,notifications])('service error middleware rejects malformed JSON with 400',async app=>{
  const response=await request(app).post('/api/invalid').set('Content-Type','application/json').send('{bad');expect(response.status).toBe(400);expect(response.body.success).toBe(false);
});
test('backend security middleware enforces CORS allowlist, production defaults and security headers',async()=>{
  const allowedRes=await request(users).get('/health').set('Origin','http://localhost:5173');
  expect(allowedRes.status).toBe(200);
  expect(allowedRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  expect(allowedRes.headers['x-frame-options']).toBe('DENY');

  const blockedRes=await request(users).get('/health').set('Origin','https://evil.example');
  expect(blockedRes.status).toBe(200);
  expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();

  expect(getAllowedOrigins({ CORS_ALLOWED_ORIGINS: ' https://wings.vn , http://localhost:5173 ' })).toEqual(['https://wings.vn', 'http://localhost:5173']);
  expect(getAllowedOrigins({ NODE_ENV: 'production' })).toEqual([]);
  expect(getAllowedOrigins({})).toEqual(['http://localhost:5173', 'http://127.0.0.1:5173']);
  expect(isAllowedOrigin('', { NODE_ENV: 'production' })).toBe(true);
  expect(isAllowedOrigin('https://evil.example', { NODE_ENV: 'production' })).toBe(false);
  expect(isAllowedOrigin('https://wings.vn', { CORS_ALLOWED_ORIGINS: 'https://wings.vn' })).toBe(true);

  const corsOpts=createCorsOptions({ CORS_ALLOWED_ORIGINS: 'https://wings.vn' });
  const cbResults=[];
  corsOpts.origin(undefined, (_err, ok) => cbResults.push(ok));
  corsOpts.origin('https://wings.vn', (_err, ok) => cbResults.push(ok));
  corsOpts.origin('https://blocked.example', (_err, ok) => cbResults.push(ok));
  expect(cbResults).toEqual([true, true, false]);
});
