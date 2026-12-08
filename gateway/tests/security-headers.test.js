import test from 'node:test';
import assert from 'node:assert/strict';
import { getAllowedOrigins, applyCorsHeaders } from '../src/security.js';

test('gateway uses explicit development origins and rejects untrusted origins', () => {
  assert.deepEqual(getAllowedOrigins({ NODE_ENV: 'development' }), ['http://localhost:5173', 'http://127.0.0.1:5173']);
  assert.deepEqual(getAllowedOrigins({ NODE_ENV: 'production' }), []);
  assert.deepEqual(getAllowedOrigins({ CORS_ALLOWED_ORIGINS: 'https://app.example, https://admin.example' }), ['https://app.example', 'https://admin.example']);
});

test('gateway CORS varies only for an allowed Origin', () => {
  const headers = {};
  const response = { setHeader(name, value) { headers[name] = value; } };
  const previous = process.env.CORS_ALLOWED_ORIGINS;
  process.env.CORS_ALLOWED_ORIGINS = 'http://localhost:5173';
  applyCorsHeaders({ headers: { origin: 'http://localhost:5173' } }, response);
  assert.equal(headers['Access-Control-Allow-Origin'], 'http://localhost:5173');
  assert.equal(headers.Vary, 'Origin');
  delete headers['Access-Control-Allow-Origin'];
  delete headers.Vary;
  applyCorsHeaders({ headers: { origin: 'https://untrusted.example' } }, response);
  assert.equal(headers['Access-Control-Allow-Origin'], undefined);
  assert.equal(headers.Vary, undefined);
  if (previous === undefined) delete process.env.CORS_ALLOWED_ORIGINS;
  else process.env.CORS_ALLOWED_ORIGINS = previous;
});
