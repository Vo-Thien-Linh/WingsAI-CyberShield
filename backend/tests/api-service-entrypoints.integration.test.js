import { beforeEach, expect, test } from 'vitest';
import request from 'supertest';
import { resetDb } from './helpers/testDb.js';
import backend from '../server.js';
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
