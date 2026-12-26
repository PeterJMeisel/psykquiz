// Ingången för Cloudflare. Filerna i www/ visas direkt; bara / och /api/ kommer hit (se wrangler.jsonc),
// och adresser som saknar fil. pluggvan.se visar landningssidan (www/landning/), övriga adresser visar appen.
import { DurableObject } from 'cloudflare:workers';
import { handleApi } from './api.js';

// Räknar förbrukningen per dygn och felaktiga AI-koder per timme. Inga frågor, svar eller ljud sparas.
export class Raknare extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS antal (nyckel TEXT, period TEXT, n INTEGER NOT NULL, PRIMARY KEY (nyckel, period))');
  }

  get(nyckel, period) {
    return this.sql.exec('SELECT n FROM antal WHERE nyckel = ? AND period = ?', nyckel, period).toArray()[0]?.n ?? 0;
  }

  add(nyckel, period, delta) {
    this.sql.exec('INSERT INTO antal VALUES (?1, ?2, MAX(0, ?3)) ON CONFLICT DO UPDATE SET n = MAX(0, n + ?3)', nyckel, period, Math.round(delta));
  }

  // Reserverar n om det ryms under max. Ger false när taket är nått.
  reserve(nyckel, period, n, max) {
    if (this.get(nyckel, period) + n > max) return false;
    this.add(nyckel, period, n);
    return true;
  }

  // Räknar en felaktig kod och städar bort spärrar från tidigare timmar.
  badCode(nyckel, period) {
    this.sql.exec("DELETE FROM antal WHERE nyckel LIKE 'kod:%' AND period <> ?", period);
    this.add(nyckel, period, 1);
  }
}

const START = 'pluggvan.se';
const TILL_START = ['www.pluggvan.se', 'pluggvan.com', 'www.pluggvan.com'];

// Landningssidan ska kunna hittas i sökmotorer, till skillnad från appen (se www/_headers).
async function landning(request, env) {
  const svar = await env.ASSETS.fetch(new Request(new URL('/landning/', request.url), request));
  const headers = new Headers(svar.headers);
  headers.delete('X-Robots-Tag');
  return new Response(svar.body, { status: svar.status, headers });
}

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (TILL_START.includes(url.hostname)) return Response.redirect(`https://${START}${url.pathname}${url.search}`, 301);
    if (url.pathname === '/') return url.hostname === START ? landning(request, env) : env.ASSETS.fetch(request);
    // Okända adresser (t.ex. favicon.ico) hamnar också här och ska inte räknas som felaktiga AI-koder
    if (!url.pathname.startsWith('/api/')) return new Response('Sidan finns inte', { status: 404 });
    return handleApi(request, env, env.RAKNARE.get(env.RAKNARE.idFromName('alla')), p => ctx.waitUntil(p));
  },
};
