/* How many people are playing right now.
 *
 * Each open game sends a random id about once a minute. The id is stored under the current
 * minute, so "playing now" means "heard from in this minute or the one before". Nothing else
 * is kept: no names, no addresses, and the id changes every time the game is opened.
 */
import { getStore } from '@netlify/blobs';

const MINUTE = 60_000;
const MAX_CLEANUP = 50;

const reply = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
});

export default async function players(request, context) {
  if (request.method !== 'POST') return reply(405, { error: 'Use POST' });
  let id, leaving;
  try {
    const text = await request.text();
    if (text.length > 200) return reply(413, { error: 'Too large' });
    ({ id, leaving } = JSON.parse(text));
  } catch { return reply(400, { error: 'Bad request' }); }
  if (typeof id !== 'string' || !/^[a-z0-9]{16,32}$/.test(id)) return reply(400, { error: 'Bad id' });

  const store = getStore({ name: 'players', consistency: 'strong' });
  const now = Math.floor(Date.now() / MINUTE);
  if (leaving === true) {
    await Promise.all([now, now - 1].map(minute => store.delete(`${minute}/${id}`)));
    return reply(200, { ok: true });
  }

  await store.set(`${now}/${id}`, '1');
  const { blobs } = await store.list();
  const here = new Set([id]), old = [];
  for (const { key } of blobs) {
    const [minute, who] = key.split('/');
    if (Number(minute) >= now - 1) here.add(who); else old.push(key);
  }
  if (old.length) {
    const cleanup = Promise.allSettled(old.slice(0, MAX_CLEANUP).map(key => store.delete(key)));
    if (context?.waitUntil) context.waitUntil(cleanup); else await cleanup;
  }
  return reply(200, { players: here.size });
}

export const config = {
  path: '/api/players',
  rateLimit: { windowLimit: 200, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
