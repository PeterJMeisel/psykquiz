// ---------------------------------------------------------------------------
// AI i Pluggvän: rättning av seminariesvar, "Fråga AI" under Mer info och tal till text.
// Sidan kan läsas av alla som har adressen och innehåller därför inga nycklar. Allt går via
// Pluggväns egen server (server/), som kräver en AI-kod. Koden skrivs in en gång och sparas
// bara i telefonen (saved.aiKod). Skriv aldrig in koden i det här repot.
// Taltolkningen: 16 kHz-ljud över en WebSocket, och ljud skickas bara när man pratar.
// Filen använder saved, persist och esc från index.html.
// ---------------------------------------------------------------------------
const AI = (() => {
  // Den gamla adressen på GitHub Pages har ingen egen server och använder Kalipras tills flytten är klar.
  const BASE = location.hostname.endsWith('.github.io') ? 'https://kalipra.se/api/psykquiz/' : new URL('/api/', location.href).href;
  let status = null;                       // { ok, tal, maxSeconds } när koden har godkänts

  const TEXT = {
    kod: 'AI-koden stämmer inte. Skriv in den igen.',
    rate: 'För många felaktiga försök med AI-koden. Vänta en timme och försök igen.',
    quota: 'Dagens gräns för AI är nådd. Försök igen i morgon.',
    rate_limited: 'AI:n har mycket att göra just nu. Vänta en stund och försök igen.',
    not_configured: 'AI:n är avstängd just nu.',
    too_large: 'Texten är för lång. Korta ner den och försök igen.',
    bad_request: 'Texten kunde inte skickas. Kontrollera att den inte är tom eller för lång.',
    refused: 'AI:n kunde inte svara på det här. Formulera om och försök igen.',
    network: 'Det gick inte att nå AI:n. Kontrollera nätet och försök igen.',
  };
  const message = code => TEXT[code] || 'AI:n kunde inte svara just nu. Försök igen om en stund.';

  async function call(path, body) {
    let r;
    try {
      r = await fetch(BASE + path, {
        method: body ? 'POST' : 'GET', cache: 'no-store',
        headers: { 'x-psykquiz-kod': saved.aiKod || '', ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch { throw new Error('network'); }
    let data = null;
    try { data = await r.json(); } catch {}
    if (r.ok && data) return data;
    const code = data?.error || 'upstream';
    if (code === 'kod') { status = null; delete saved.aiKod; persist(); }
    throw new Error(code);
  }

  // Ser till att en godkänd kod finns. Saknas den visas ett formulär i box (ett tomt element)
  // och next körs när koden har godkänts. Ger true om det är klart direkt.
  async function ready(box, next) {
    if (saved.aiKod) {
      if (status) return true;
      try { status = await call('status'); return true; }
      catch (e) {
        if (e.message !== 'kod') { note(box, message(e.message)); return false; }
      }
    }
    codeForm(box, next);
    return false;
  }

  function note(box, text) { box.innerHTML = `<p class="card ainote" role="alert">${esc(text)}</p>`; }

  function codeForm(box, next) {
    box.innerHTML = `<form class="card codeform">
      <label class="label" style="margin-top:0" for="aikod">AI-kod</label>
      <p class="hint">Koden behövs bara första gången. Den sparas i telefonen.</p>
      <input id="aikod" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX">
      <p class="err" role="alert"></p>
      <button class="primary">Spara koden</button></form>`;
    const form = box.firstElementChild, input = form.querySelector('input'), btn = form.querySelector('button');
    input.focus();
    form.onsubmit = async e => {
      e.preventDefault();
      if (!input.value.trim()) return;
      // Rubriker får bara innehålla enkla tecken
      saved.aiKod = input.value.replace(/[^0-9a-z-]/gi, ''); btn.disabled = true;
      try { status = await call('status'); persist(); box.innerHTML = ''; next?.(); }
      catch (err) { delete saved.aiKod; persist(); btn.disabled = false; form.querySelector('.err').textContent = message(err.message); }
    };
  }

  // --- Tal till text ---------------------------------------------------------
  const HANG_MS = 800;                     // så länge efter talet som ljud fortsätter skickas
  const SILENCE_STOP_MS = 20000;           // stoppar efter så lång tystnad
  const MIC = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/></svg>';
  const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

  function toPcm16k(input, rate) {
    const ratio = rate / 16000, out = new Int16Array(Math.floor(input.length / ratio));
    for (let i = 0; i < out.length; i++) {
      const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = a; j < b && j < input.length; j++) sum += input[j];
      const v = Math.max(-1, Math.min(1, sum / (b - a)));
      out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    return out;
  }

  function parseLive(data) {
    try {
      const m = JSON.parse(data);
      const text = m.channel?.alternatives?.[0]?.transcript;
      return (!m.type || m.type === 'Results') && typeof text === 'string' ? { text, final: !!m.is_final } : null;
    } catch { return null; }
  }

  // Ersätter den preliminära texten (len tecken från anchor) med ny text.
  function replaceLive(value, anchor, len, piece) {
    const before = value.slice(0, anchor), after = value.slice(anchor + len);
    const text = piece.replace(/\s+/g, ' ').trim();
    if (!text) return { value: before + after, len: 0 };
    const ins = (before && !/\s$/.test(before) ? ' ' : '') + text + (after && !/^[\s.,;:!?)]/.test(after) ? ' ' : '');
    return { value: before + ins + after, len: ins.length };
  }

  function micError(name) {
    if (name === 'NotAllowedError' || name === 'SecurityError')
      return 'Pluggvän får inte använda mikrofonen. Tillåt mikrofonen för appen i telefonens inställningar. Du kan också använda mikrofonen på tangentbordet.';
    if (name === 'NotFoundError') return 'Ingen mikrofon hittades.';
    if (name === 'NotReadableError' || name === 'AbortError') return 'Mikrofonen används av en annan app. Stäng den och försök igen.';
    return 'Det gick inte att starta mikrofonen. Du kan använda mikrofonen på tangentbordet i stället.';
  }

  // Kopplar en mikrofonknapp till en textruta. box: plats för meddelanden och kodformuläret.
  // onBusy(true/false) anropas när inspelningen börjar och slutar.
  function mic(btn, area, box, onBusy = () => {}) {
    let phase = 'idle', stop = null;
    const label = html => { btn.innerHTML = html; };
    const idle = () => { phase = 'idle'; label(MIC + 'Tala in'); btn.classList.remove('rec'); btn.disabled = false; area.readOnly = false; onBusy(false); };
    label(MIC + 'Tala in');

    btn.onclick = () => phase === 'recording' ? stop() : phase === 'idle' && begin();

    async function begin() {
      phase = 'starting'; btn.disabled = true; box.innerHTML = '';
      if (!await ready(box, begin)) { idle(); return; }
      if (!status.tal) { note(box, 'Talet är avstängt just nu. Du kan använda mikrofonen på tangentbordet.'); idle(); return; }
      if (!navigator.mediaDevices?.getUserMedia) { note(box, micError('')); idle(); return; }
      onBusy(true); label('Startar …');
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
      catch (e) { note(box, micError(e?.name)); idle(); return; }
      if (!area.isConnected) { stream.getTracks().forEach(t => t.stop()); return; }
      live(stream);
    }

    function live(stream) {
      const ws = new WebSocket(BASE.replace(/^http/, 'ws') + 'tal', ['psykquiz', 'kod.' + saved.aiKod]);
      ws.binaryType = 'arraybuffer';
      const ctx = new AudioContext(); ctx.resume().catch(() => {});
      const source = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1);
      let opened = false, stopping = false, anyText = false, silent = false, timer, closeTimer, t0 = 0;
      let anchor = area.selectionEnd ?? area.value.length, shown = 0;
      area.readOnly = true;

      const show = (text, final) => {
        const r = replaceLive(area.value, anchor, shown, text);
        area.value = r.value; shown = r.len;
        if (final) { anchor += shown; shown = 0; }
        area.scrollTop = area.scrollHeight;
        area.dispatchEvent(new Event('input'));
      };

      let noise = 0.005, sending = false, hang = 0, lastSpeech = performance.now(), lastSend = lastSpeech;
      const preroll = [];
      const send = d => { if (ws.readyState === 1) { ws.send(d); lastSend = performance.now(); } };
      proc.onaudioprocess = e => {
        if (!area.isConnected) { stopping = true; ws.close(1000); teardown(); return; }   // sidan har bytts
        if (ws.readyState !== 1 || stopping) return;
        const input = e.inputBuffer.getChannelData(0), ms = input.length / ctx.sampleRate * 1000;
        let sum = 0; for (const v of input) sum += v * v;
        const rms = Math.sqrt(sum / input.length), speaking = rms > Math.max(0.01, noise * 2.5);
        // Brusnivån sjunker snabbt mot tystnad och stiger långsamt, så att jämnt brus slutar räknas som tal
        noise = rms < noise ? noise * 0.9 + rms * 0.1 : speaking ? noise * 0.99 + rms * 0.01 : noise * 0.98 + rms * 0.02;
        const pcm = toPcm16k(input, ctx.sampleRate), now = performance.now();
        if (speaking) { lastSpeech = now; hang = HANG_MS; } else hang -= ms;
        if (speaking && !sending) { sending = true; while (preroll.length) send(preroll.shift()); }
        if (sending) {
          send(pcm);
          if (hang <= 0) { sending = false; send('{"type":"Finalize"}'); }
        } else {
          preroll.push(pcm); if (preroll.length > 2) preroll.shift();
          if (now - lastSend > 4000) send('{"type":"KeepAlive"}');
          if (now - lastSpeech > SILENCE_STOP_MS) { silent = true; stop(); }
        }
      };
      source.connect(proc); proc.connect(ctx.destination);

      const hidden = () => { if (document.hidden) stop(); };
      document.addEventListener('visibilitychange', hidden);
      function teardown() {
        clearInterval(timer); clearTimeout(closeTimer); document.removeEventListener('visibilitychange', hidden);
        proc.onaudioprocess = null; source.disconnect(); proc.disconnect();
        stream.getTracks().forEach(t => t.stop()); ctx.close().catch(() => {});
      }
      const maxText = () => `Inspelningen stoppades efter ${clock(status.maxSeconds)}. Tryck på Tala in igen för att fortsätta.`;

      ws.onopen = () => {
        opened = true; phase = 'recording'; btn.disabled = false; btn.classList.add('rec'); t0 = Date.now(); lastSpeech = performance.now();
        const tick = () => {
          const s = (Date.now() - t0) / 1000;
          if (!stopping) label('<span class="dot"></span>Stoppa ' + clock(s));
          if (s > status.maxSeconds - 2 && !stopping) { stop(); note(box, maxText()); }
        };
        tick(); timer = setInterval(tick, 500);
      };
      ws.onmessage = e => {
        const r = parseLive(e.data);
        if (!r || !area.isConnected) return;
        if (r.text.trim()) anyText = true;
        if (r.text.trim() || shown) show(r.text, r.final);
      };
      ws.onclose = e => {
        teardown();
        if (!area.isConnected) return;
        if (!opened) note(box, 'Det gick inte att starta taltolkningen. Dagens gräns kan vara nådd. Du kan använda mikrofonen på tangentbordet i stället.');
        else if (e.code === 4000) note(box, maxText());
        else if (e.code !== 1000 && !stopping) note(box, 'Inspelningen avbröts. Det du redan har sagt finns kvar.');
        else if (!anyText) note(box, 'Inga ord hördes. Försök igen närmare mikrofonen.');
        else if (silent) note(box, 'Inspelningen stoppades eftersom det var tyst.');
        idle();
      };
      stop = () => {
        if (stopping) return;
        stopping = true; btn.disabled = true; label('Skriver ut …');
        if (ws.readyState === 1) ws.send('{"type":"CloseStream"}');
        stream.getTracks().forEach(t => t.stop());
        closeTimer = setTimeout(() => ws.close(1000), 5000);   // servern stänger när sista texten har kommit
      };
    }
  }

  // --- Fråga AI --------------------------------------------------------------
  const chats = new Map();                 // samtalet per fråga, tills appen stängs

  // Ritar Fråga AI i el. key: vilken sida samtalet hör till. material: texten på sidan.
  function chat(el, key, material) {
    if (!chats.has(key)) chats.set(key, []);
    const log = chats.get(key);            // varannan student/AI
    el.innerHTML = `<section class="card">
      <h2>Fråga AI</h2>
      <p class="hint">Fråga om något är oklart, eller be om en annan förklaring eller fler exempel.</p>
      <div class="chatlog" aria-live="polite"></div>
      <textarea class="chatin" aria-label="Din fråga" maxlength="3000" placeholder="Skriv eller tala in din fråga"></textarea>
      <div class="msg"></div>
      <div class="row"><button class="secondary micbtn" type="button"></button><button class="primary send" type="button">Fråga</button></div>
      <p class="hint" style="margin:10px 0 0">AI:n kan ha fel. Jämför med boken om du är osäker.</p></section>`;
    const list = el.querySelector('.chatlog'), area = el.querySelector('textarea'), box = el.querySelector('.msg'), btn = el.querySelector('.send'), micBtn = el.querySelector('.micbtn');
    const draw = pending => {
      list.innerHTML = [...log, ...(pending ? [pending] : [])].map((t, i) => `<div class="bubble ${i % 2 ? 'ai' : 'me'}">${esc(t)}</div>`).join('')
        + (pending ? '<div class="bubble ai wait"><span class="spin"></span>Tänker …</div>' : '');
    };
    draw();
    mic(micBtn, area, box, busy => { btn.disabled = busy; });
    const ask = async () => {
      const q = area.value.trim();
      if (!q) { area.focus(); return; }
      btn.disabled = micBtn.disabled = true; box.innerHTML = '';
      try {
        if (!await ready(box, ask)) return;
        area.value = ''; draw(q); list.lastElementChild.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        const { svar } = await call('fraga', { material: material.slice(0, 16000), meddelanden: [...log, q].slice(-21) });
        log.push(q, svar); draw();
        list.children[list.children.length - 2]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (e) {
        draw(); area.value = q;
        if (e.message === 'kod') codeForm(box, ask); else note(box, message(e.message));
      } finally { btn.disabled = micBtn.disabled = false; }
    };
    btn.onclick = ask;
  }

  return { ready, call, message, note, codeForm, mic, chat };
})();
