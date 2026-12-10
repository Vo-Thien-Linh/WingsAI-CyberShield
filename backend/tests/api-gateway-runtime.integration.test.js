import http from 'node:http';
import net from 'node:net';
import {afterAll,beforeAll,expect,test,vi} from 'vitest';
import request from 'supertest';
import { getAllowedOrigins } from '../../gateway/src/security.js';
let gateway,upstream;
const received=[];
beforeAll(async()=>{
  upstream=http.createServer((req,res)=>{let body='';req.on('data',chunk=>{body+=chunk;});req.on('end',()=>{received.push({url:req.url,headers:req.headers,method:req.method,body});if(req.url.includes('health')){res.writeHead(200,{'content-type':'application/json'});res.end('{"status":"UP"}');}else{res.writeHead(201,{'content-type':'application/json','x-upstream':'real-http'});res.end(JSON.stringify({url:req.url,method:req.method,body}));}});});
  upstream.on('upgrade',(req,socket)=>{received.push({url:req.url,upgrade:true});socket.end('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\nupgraded');});
  await new Promise(resolve=>upstream.listen(0,'127.0.0.1',resolve));
  const url=`http://127.0.0.1:${upstream.address().port}`;
  for(const name of ['PLATFORM_SERVICE_URL','AI_SERVICE_URL','USER_SERVICE_URL','POST_SERVICE_URL','MODERATION_SERVICE_URL','REALTIME_SERVICE_URL'])vi.stubEnv(name,url);
  gateway=(await import('../../gateway/server.js')).default;
  await new Promise(resolve=>gateway.listen(0,'127.0.0.1',resolve));
});
afterAll(async()=>{if(gateway){gateway.closeAllConnections();await new Promise(resolve=>gateway.close(resolve));}if(upstream?.listening){upstream.closeAllConnections();await new Promise(resolve=>upstream.close(resolve));}vi.unstubAllEnvs();});
test.each(['/api/posts','/api/users','/api/groups','/api/reports','/api/appeals','/api/notifications','/api/v1/auth','/api/v1/messages','/api/v1/livestreams','/api/v1/moderate'])('gateway forwards real HTTP requests for %s',async path=>{const response=await request(gateway).post(path+'?page=2').set('Authorization','Bearer gateway-test').send({message:'Tiếng Việt'});expect(response.status).toBe(201);expect(response.headers['x-upstream']).toBe('real-http');expect(JSON.parse(response.body.body)).toEqual({message:'Tiếng Việt'});expect(received.at(-1)).toMatchObject({url:path+'?page=2',headers:expect.objectContaining({authorization:'Bearer gateway-test','x-forwarded-proto':'http'})});});
test('gateway health contacts all six actual local HTTP endpoints',async()=>{const response=await request(gateway).get('/api/gateway/health');expect(response.status).toBe(200);expect(response.body.services).toHaveLength(6);expect(response.body.services.every(service=>service.status==='UP')).toBe(true);});
test('gateway returns inventory, CORS preflight and unknown-route contracts',async()=>{
  expect((await request(gateway).get('/api/gateway/routes')).body.routes.length).toBeGreaterThan(10);
  expect((await request(gateway).options('/api/posts')).status).toBe(204);
  const allowedPreflight = await request(gateway).options('/api/posts').set('Origin', 'http://localhost:5173');
  expect(allowedPreflight.status).toBe(204);
  expect(allowedPreflight.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  expect(allowedPreflight.headers.vary).toContain('Origin');
  const blockedPreflight = await request(gateway).options('/api/posts').set('Origin', 'https://evil.example');
  expect(blockedPreflight.status).toBe(403);
  expect(blockedPreflight.headers['access-control-allow-origin']).toBeUndefined();
  expect(getAllowedOrigins({ CORS_ALLOWED_ORIGINS: 'https://wings.vn, http://localhost:5173' })).toEqual(['https://wings.vn', 'http://localhost:5173']);
  expect(getAllowedOrigins({ NODE_ENV: 'production' })).toEqual([]);
  expect(getAllowedOrigins({})).toEqual(['http://localhost:5173', 'http://127.0.0.1:5173']);
  expect((await request(gateway).get('/unowned')).status).toBe(404);
});
test('gateway transports an actual TCP WebSocket upgrade handshake to its owner',async()=>{
  const data=await new Promise((resolve,reject)=>{const socket=net.connect(gateway.address().port,'127.0.0.1',()=>{socket.write('GET /api/v1/messages/ws/test-user HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');});let result='';socket.on('data',chunk=>{result+=chunk;});socket.on('end',()=>{socket.destroy();resolve(result);});socket.on('error',reject);socket.setTimeout(3000,()=>{socket.destroy();reject(Error('Upgrade timed out'));});});
  expect(data).toContain('101 Switching Protocols');expect(data).toContain('upgraded');expect(received.at(-1)).toMatchObject({url:'/api/v1/messages/ws/test-user',upgrade:true});
});
test('gateway reports real connection failures after its upstream stops',async()=>{
  upstream.closeAllConnections();await new Promise(resolve=>upstream.close(resolve));
  const response=await request(gateway).get('/api/posts');expect(response.status).toBe(503);expect(response.body.error).toBe('Service Unavailable');
  const health=await request(gateway).get('/api/health');expect(health.status).toBe(207);expect(health.body.services.every(service=>service.status==='DOWN')).toBe(true);
});
