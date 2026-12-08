import { expect, test } from 'vitest';
import { pool } from './helpers/testDb.js';
import { attachRealtimePublisher, startRealtimeListener } from '../src/services/postgresRealtimeBridge.js';

test('PostgreSQL LISTEN/NOTIFY transports remote events and suppresses the local publisher echo', async () => {
  let ready, receive;
  const listening = new Promise(resolve => { ready = resolve; });
  const received = new Promise(resolve => { receive = resolve; });
  const forwarded = [];
  const listenerPool = {
    async connect() {
      const connection = await pool.connect();
      return {
        on: (...args) => connection.on(...args),
        async query(sql) { const result = await connection.query(sql); if (sql.startsWith('LISTEN')) ready(); return result; },
        release: () => connection.release(),
      };
    },
  };
  const stop = startRealtimeListener({ pool: listenerPool, realtimeService: { broadcastLocal(event) { forwarded.push(event); receive(event); } } });
  try {
    await listening;
    let publish;
    attachRealtimePublisher({ pool, realtimeService: { setPublisher(callback) { publish = callback; } } });
    await publish({ type: 'LOCAL_EVENT' });
    await pool.query('SELECT pg_notify($1, $2)', ['nexussocial_realtime', JSON.stringify({ source: 'integration-remote-service', event: { type: 'POST_CREATED', postId: '123' } })]);
    expect(await received).toEqual({ type: 'POST_CREATED', postId: '123' });
    expect(forwarded).toEqual([{ type: 'POST_CREATED', postId: '123' }]);
  } finally {
    await stop();
  }
});
