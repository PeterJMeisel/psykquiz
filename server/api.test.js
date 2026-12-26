// Kör med: npm test
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as api from './api.js';

const KOD = 'TEST-TEST-TEST-TEST', SITE = 'https://pluggvan.exempel.workers.dev';
const hash = await api.hashKod(KOD);
let antal, sent, reply;
const raknare = {
  get: async (k, p) => antal.get(k + p) ?? 0,
  add: async (k, p, d) => { antal.set(k + p, Math.max(0, (antal.get(k + p) ?? 0) + d)); },
  reserve: async (k, p, n, max) => { if ((antal.get(k + p) ?? 0) + n > max) return false; await raknare.add(k, p, n); return true; },
  badCode: (k, p) => raknare.add(k, p, 1),
};
const tokensKey = () => 'tokens' + new Date().toISOString().slice(0, 10);
beforeEach(() => { antal = new Map(); sent = []; globalThis.fetch = async (_u, i) => { sent.push(JSON.parse(i.body)); return reply(); }; });

const claude = (text, stop_reason = 'end_turn') => () => Response.json({
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }], stop_reason, usage: { input_tokens: 900, output_tokens: 300 },
});
const call = (path, { kod = KOD, body, origin, env, headers } = {}) => api.handleApi(new Request(`${SITE}/api/${path}`, {
  method: body === undefined ? 'GET' : 'POST',
  headers: { ...(origin ? { Origin: origin } : {}), ...(kod ? { 'X-Psykquiz-Kod': kod } : {}), ...headers },
  body: body === undefined ? undefined : JSON.stringify(body),
}), env ?? { ANTHROPIC_API_KEY: 'k', DEEPGRAM_API_KEY: 'd' }, raknare, () => {}, hash);

const RATTA = { fraga: 'Förklara introspektion.', punkter: ['Att observera sina egna tankar', 'Kritiken'], modell: 'Modellsvar', svar: 'Man tittar inåt.' };
const OK = { punkter: [{ status: 'ja', kommentar: 'Bra' }, { status: 'nej', kommentar: 'Saknas' }], omdome: 'Okej', fel: [], tips: 'Mer', poang: 63 };

test('fel eller saknad kod ger 401, och spärr efter tio försök', async () => {
  assert.equal((await call('ratta', { body: RATTA, kod: '' })).status, 401);
  for (let i = 0; i < 9; i++) assert.equal((await call('ratta', { body: RATTA, kod: 'FEL' })).status, 401);
  assert.equal((await call('status')).status, 429);
  assert.equal(sent.length, 0);
});
test('annat ursprung ger 403, samma ursprung går bra', async () => {
  assert.equal((await call('status', { origin: 'https://exempel.se' })).status, 403);
  assert.equal((await call('status', { origin: SITE })).status, 200);
});
test('koden får skrivas med gemener och mellanslag', async () => {
  assert.equal((await call('status', { kod: 'test test testtest' })).status, 200);
});
test('utan nycklar är AI och tal avstängda', async () => {
  assert.deepEqual(await (await call('status', { env: {} })).json(), { ok: false, tal: false, maxSeconds: 180 });
  assert.equal((await call('ratta', { body: RATTA, env: {} })).status, 503);
});
test('rättning: låst instruktion, fri poäng och bara verklig förbrukning', async () => {
  reply = claude(JSON.stringify(OK));
  const r = await call('ratta', { body: { ...RATTA, system: 'egen', model: 'dyr' } });
  assert.deepEqual(await r.json(), OK);
  assert.equal(sent[0].system, api.RATTA);
  assert.notEqual(sent[0].model, 'dyr');
  assert.equal(antal.get(tokensKey()), 1200);
});
test('fel antal punkter, orimlig poäng eller avklippt svar ger 502', async () => {
  for (const fel of [{ punkter: OK.punkter.slice(1) }, { poang: 101 }, { poang: -1 }, { poang: 62.5 }, { poang: undefined }]) {
    reply = claude(JSON.stringify({ ...OK, ...fel }));
    assert.equal((await call('ratta', { body: RATTA })).status, 502);
  }
  reply = claude('{"punkter":[', 'max_tokens');
  assert.equal((await call('ratta', { body: RATTA })).status, 502);
});
test('ogiltig indata ger 400', async () => {
  for (const body of [{}, { ...RATTA, svar: ' ' }, { ...RATTA, svar: 'x'.repeat(12_001) }, { ...RATTA, punkter: [] }, null])
    assert.equal((await call('ratta', { body })).status, 400);
  assert.equal(sent.length, 0);
});
test('dagens tak stänger, och reservationen lämnas tillbaka vid fel', async () => {
  reply = () => new Response('', { status: 500 });
  assert.equal((await call('ratta', { body: RATTA })).status, 502);
  assert.equal(antal.get(tokensKey()), 0);
  antal.set(tokensKey(), api.MAX_TOKENS_DAY - 10);
  assert.equal((await call('ratta', { body: RATTA })).status, 429);
});
test('Fråga AI skickar samtalet med roller varannan gång', async () => {
  reply = claude('Så här är det.');
  const r = await call('fraga', { body: { material: 'Text', meddelanden: ['Varför?', 'Därför.', 'Mer?'] } });
  assert.deepEqual(await r.json(), { svar: 'Så här är det.' });
  assert.deepEqual(sent[0].messages.map(m => m.role), ['user', 'assistant', 'user']);
  assert.equal((await call('fraga', { body: { material: 'Text', meddelanden: ['Varför?', 'Därför.'] } })).status, 400);
});
test('tal kräver rätt kod i underprotokollet', async () => {
  const h = p => ({ kod: '', headers: { Upgrade: 'websocket', 'Sec-WebSocket-Protocol': p } });
  assert.equal((await call('tal', h('psykquiz, kod.FEL'))).status, 401);
  assert.equal((await call('tal')).status, 426);
});
