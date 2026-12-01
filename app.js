'use strict';

/* ================= Speicher & Format ================= */
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const cfg = { url: LS.get('dj_url', ''), token: LS.get('dj_token', '') };
let state = LS.get('dj_cache', null); // { positionen, kurse, zeit }

const fEur0 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const fEur2 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eur = (v) => fEur2.format(v);
const eur0 = (v) => fEur0.format(v);
const pct1 = (v) => v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %';
const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '');
const sPct = (v) => sign(v) + Math.abs(v).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' %';
const sEur = (v) => sign(v) + fEur2.format(Math.abs(v));
const num = (v) => v.toLocaleString('de-DE', { maximumFractionDigits: 8 });
const dDate = (s) => { if (!s) return 'nie'; const p = String(s).slice(0, 10).split('-'); return p.length === 3 ? `${p[2]}.${p[1]}.${p[0]}` : String(s); };
const today = () => new Date().toISOString().slice(0, 10);
const $ = (id) => document.getElementById(id);
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const KAT_COLOR = { ETF: 'var(--c-etf)', Aktie: 'var(--c-aktie)', Krypto: 'var(--c-krypto)' };

/* ================= Backend ================= */
async function api(params, post) {
  if (!cfg.url || !cfg.token) throw new Error('Nicht verbunden');
  let res;
  if (post) {
    res = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...params, token: cfg.token }) });
  } else {
    const q = new URLSearchParams({ ...params, token: cfg.token, _: Date.now() });
    res = await fetch(cfg.url + (cfg.url.includes('?') ? '&' : '?') + q.toString());
  }
  if (!res.ok) throw new Error('Server antwortet nicht (' + res.status + ')');
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data;
}

/* ================= Berechnung ================= */
function compute(s) {
  const kurse = (s && s.kurse) || {};
  const rows = ((s && s.positionen) || []).map((p) => {
    const k = kurse[p.symbol] || {};
    const kurs = Number(k.kurs) || Number(p.letzterKurs) || 0;
    const vortag = Number(k.vortag) || kurs;
    const stueck = Number(p.stueck) || 0, einstand = Number(p.einstand) || 0;
    const wert = stueck * kurs;
    return {
      ...p, kurs, vortag, kursFehler: k.fehler || (!k.kurs ? 'Kein Kurs' : ''), wert,
      perf: einstand && kurs ? (kurs / einstand - 1) * 100 : 0,
      gewinn: einstand && kurs ? stueck * (kurs - einstand) : 0,
      tag: stueck * (kurs - vortag), tagPct: vortag ? (kurs / vortag - 1) * 100 : 0
    };
  });
  const total = rows.reduce((a, r) => a + r.wert, 0);
  rows.forEach((r) => { r.anteil = total ? (r.wert / total) * 100 : 0; });
  rows.sort((a, b) => b.wert - a.wert);
  const sum = (f) => rows.filter(f).reduce((a, r) => a + r.wert, 0);
  const gewinn = rows.reduce((a, r) => a + r.gewinn, 0);
  const tag = rows.reduce((a, r) => a + r.tag, 0);
  const klassen = ['ETF', 'Aktie', 'Krypto'].map((k) => ({ k, wert: sum((r) => r.kategorie === k) })).filter((x) => x.wert > 0)
    .map((x) => ({ ...x, anteil: total ? (x.wert / total) * 100 : 0 }));
  const risiko = rows.map(riskOf).sort((a, b) => b.score - a.score || b.anteil - a.anteil);
  return {
    rows, total, gewinn, tag,
    gewinnPct: total - gewinn ? (gewinn / (total - gewinn)) * 100 : 0,
    tagPct: total - tag ? (tag / (total - tag)) * 100 : 0,
    klassen, risiko, spek: total ? (sum((r) => r.spekulativ) / total) * 100 : 0
  };
}

function riskOf(r) {
  let score = 0; const why = [];
  const einzel = r.kategorie !== 'ETF';
  if (einzel && r.anteil > 10) { score += 25; why.push('über 10 % Gewicht'); }
  else if (einzel && r.anteil > 7) { score += 15; why.push('über 7 % Gewicht'); }
  if (r.perf <= -30) { score += 30; why.push('über 30 % im Minus'); }
  else if (r.perf <= -15) { score += 20; why.push('über 15 % im Minus'); }
  else if (r.perf <= -5) { score += 10; why.push('im Minus'); }
  if (r.risiko === 'hoch') { score += 25; why.push('hohe Schwankung'); }
  else if (r.risiko === 'mittel') { score += 10; why.push('mittlere Schwankung'); }
  if (r.spekulativ) { score += 10; why.push('spekulativ'); }
  if (r.perf >= 50 && r.anteil >= 5) { score += 10; why.push('großer Buchgewinn'); }
  const tage = r.geprueft ? (Date.now() - new Date(r.geprueft + 'T00:00:00Z').getTime()) / 864e5 : Infinity;
  if (!r.geprueft) { score += 10; why.push('These noch nicht geprüft'); }
  else if (tage > 183) { score += 10; why.push('These über 6 Monate alt'); }
  score = Math.min(100, score);
  const status = score >= 50 ? 'Prüfen' : score >= 25 ? 'Beobachten' : 'OK';
  let hint = 'These ab und zu prüfen, sonst nichts tun.';
  if (r.perf <= -20) hint = 'These prüfen: Gilt sie noch? Wenn nein, verkaufen und den Verlust mit Gewinnen verrechnen. Wenn ja, halten.';
  else if (r.spekulativ && r.anteil > 3) hint = 'Spekulativ und über 3 % Gewicht: nicht aufstocken, eventuell reduzieren.';
  else if (r.perf >= 50 && r.anteil >= 6) hint = 'Gewinn absichern: Stop-Loss (z. B. 20 % unter Kurs) oder Teilverkauf erwägen.';
  else if (einzel && r.anteil > 10) hint = 'Klumpenrisiko: nicht weiter aufstocken.';
  else if (r.risiko === 'hoch') hint = 'Starke Schwankung: Position klein halten und die These eng verfolgen.';
  return { id: r.id, name: r.name, score, status, why: why.join(' · '), hint, these: r.these, bruch: r.bruch, geprueft: r.geprueft, anteil: r.anteil };
}
const statusCls = (s) => (s === 'Prüfen' ? 'neg' : s === 'Beobachten' ? 'warn' : 'pos');
const statusColor = (s) => (s === 'Prüfen' ? 'var(--red)' : s === 'Beobachten' ? 'var(--amber)' : 'var(--green)');

/* ================= Darstellung ================= */
function badge(text, v) { return el('span', 'badge ' + (v > 0 ? 'pos' : v < 0 ? 'neg' : ''), text); }

function render() {
  if (!cfg.url || !cfg.token) { show('setup'); return; }
  const c = compute(state);
  $('stand').textContent = state && state.zeit ? 'Stand ' + new Date(state.zeit).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'Noch keine Daten – nach unten ziehen';

  // Hero
  $('h-total').textContent = c.rows.length ? eur(c.total) : '—';
  $('h-day').replaceWith(Object.assign(badge(sEur(c.tag) + ' (' + sPct(c.tagPct) + ')', c.tag), { id: 'h-day' }));
  $('h-gain').replaceWith(Object.assign(badge(sEur(c.gewinn) + ' (' + sPct(c.gewinnPct) + ')', c.gewinn), { id: 'h-gain' }));

  // Donut
  const svg = $('donut'); svg.replaceChildren();
  const NS = 'http://www.w3.org/2000/svg';
  const R = 48, C = 2 * Math.PI * R; let off = 0;
  const bg = document.createElementNS(NS, 'circle');
  Object.entries({ cx: 60, cy: 60, r: R, fill: 'none', stroke: 'var(--card2)', 'stroke-width': 14 }).forEach(([k, v]) => bg.setAttribute(k, v));
  svg.append(bg);
  c.klassen.forEach((x) => {
    const len = (x.anteil / 100) * C;
    const ci = document.createElementNS(NS, 'circle');
    Object.entries({ cx: 60, cy: 60, r: R, fill: 'none', stroke: KAT_COLOR[x.k], 'stroke-width': 14, 'stroke-dasharray': `${Math.max(0, len - 1.5)} ${C}`, 'stroke-dashoffset': -off, transform: 'rotate(-90 60 60)' })
      .forEach(([k, v]) => ci.setAttribute(k, v));
    svg.append(ci); off += len;
  });
  const legend = $('alloc-legend'); legend.replaceChildren();
  c.klassen.forEach((x) => {
    const li = el('li'); const sw = el('span', 'sw'); sw.style.background = KAT_COLOR[x.k];
    li.append(sw, el('span', null, x.k === 'Aktie' ? 'Aktien' : x.k === 'ETF' ? 'ETFs' : x.k), el('span', 'val', pct1(x.anteil)));
    legend.append(li);
  });
  if (c.spek) { const li = el('li'); li.append(el('span', 'muted small', 'davon spekulativ'), el('span', 'val ' + (c.spek > 10 ? 'neg' : ''), pct1(c.spek))); legend.append(li); }

  // Gewichtung
  const w = $('weights'); w.replaceChildren();
  const max = Math.max(1, ...c.rows.map((r) => r.anteil));
  c.rows.forEach((r) => {
    const row = el('div', 'wrow'); const bar = el('div', 'wbar'); const fill = el('i');
    fill.style.width = (r.anteil / max) * 100 + '%'; fill.style.background = KAT_COLOR[r.kategorie] || 'var(--c-aktie)';
    bar.append(fill); row.append(el('span', 'n', r.kurz || r.name), bar, el('span', 'p', pct1(r.anteil)));
    w.append(row);
  });

  // Risiko auf Übersicht
  const hr = $('home-risk-list'); hr.replaceChildren();
  const top = c.risiko.filter((r) => r.status !== 'OK').slice(0, 4);
  if (!top.length) hr.append(el('p', 'empty', 'Alles im grünen Bereich.'));
  top.forEach((r) => {
    const m = el('button', 'mini'); m.style.width = '100%';
    m.append(el('span', null, r.name), el('span', 'badge ' + statusCls(r.status), r.status + ' · ' + r.score));
    m.addEventListener('click', () => openSheet(r.id)); hr.append(m);
  });

  // Positionen
  const list = $('pos-list'); list.replaceChildren();
  if (!c.rows.length) list.append(el('p', 'empty', 'Noch keine Positionen.'));
  c.rows.forEach((r) => {
    const it = el('button', 'item');
    const logo = el('div', 'logo', (r.kurz || r.name).replace(/^MSCI\s+/i, '').replace(/[^A-Za-zÄÖÜäöü0-9]/g, '').slice(0, 2).toUpperCase());
    logo.style.color = KAT_COLOR[r.kategorie];
    const main = el('div', 'item-main');
    const nm = el('span', 'item-name', r.kurz || r.name);
    const risk = c.risiko.find((x) => x.id === r.id);
    if (risk && risk.status !== 'OK') { const d = el('span', 'dot'); d.style.background = statusColor(risk.status); nm.append(d); }
    main.append(nm, el('span', 'item-sub', r.kursFehler ? '⚠︎ ' + r.kursFehler : num(r.stueck) + ' × ' + eur(r.kurs)));
    const right = el('div', 'item-right');
    right.append(el('span', 'item-name', eur(r.wert)), badge(sPct(r.perf), r.perf));
    it.append(logo, main, right);
    it.addEventListener('click', () => openSheet(r.id));
    list.append(it);
  });

  // Risiko-Liste
  $('spek').textContent = pct1(c.spek); $('spek').style.color = c.spek > 10 ? 'var(--red)' : '';
  const rl = $('risk-list'); rl.replaceChildren();
  c.risiko.forEach((r) => rl.append(riskCard(r)));
}

function riskCard(r) {
  const card = el('div', 'risk'); card.style.borderLeftColor = statusColor(r.status);
  const head = el('div', 'risk-head');
  head.append(el('span', 'risk-name', r.name), el('span', 'badge ' + statusCls(r.status), r.status + ' · ' + r.score + ' Punkte'));
  card.append(head);
  if (r.why) card.append(el('span', 'risk-why', r.why));
  card.append(el('span', 'risk-hint', r.hint));
  const line = (label, text) => { const p = el('span', 'risk-line'); p.append(el('b', null, label + ' '), document.createTextNode(text || '— noch nicht eingetragen')); card.append(p); };
  line('These:', r.these); line('Bricht, wenn:', r.bruch);
  card.append(el('span', 'risk-line', 'Zuletzt geprüft: ' + dDate(r.geprueft)));
  card.addEventListener('click', () => openSheet(r.id));
  return card;
}

/* ================= Navigation ================= */
let current = 'home';
function show(view) {
  ['setup', 'home', 'pos', 'risk', 'settings'].forEach((v) => { $('view-' + v).hidden = v !== view; });
  $('tabbar').hidden = view === 'setup';
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === view));
  if (view !== 'setup') current = view;
  $('scroller').scrollTop = 0;
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => show(t.dataset.tab)));
document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => show(b.dataset.goto)));

/* ================= Detail-Blatt ================= */
let editId = null;
function openSheet(id) {
  editId = id || null;
  const c = compute(state);
  const r = c.rows.find((x) => x.id === id);
  $('d-name').textContent = r ? r.name : 'Neue Position';
  const stats = $('d-stats'); stats.replaceChildren();
  if (r) {
    [['Wert', eur(r.wert)], ['Anteil', pct1(r.anteil)], ['Kurs', r.kursFehler ? '—' : eur(r.kurs)], ['Heute', sPct(r.tagPct)],
     ['Seit Kauf', sPct(r.perf)], ['Gewinn', sEur(r.gewinn)]].forEach(([k, v]) => { const s = el('div', 'stat'); s.append(el('span', null, k), el('b', null, v)); stats.append(s); });
  }
  const dr = $('d-risk'); dr.replaceChildren();
  const risk = r && c.risiko.find((x) => x.id === r.id);
  if (risk) { const card = riskCard(risk); card.style.marginBottom = '0'; card.style.background = 'var(--card2)'; dr.append(card); }
  $('f-name').value = r ? r.name : '';
  $('f-kat').value = r ? r.kategorie || 'Aktie' : 'Aktie';
  $('f-risiko').value = r ? r.risiko || 'mittel' : 'mittel';
  $('f-stueck').value = r ? r.stueck : '';
  $('f-einstand').value = r ? Math.round(r.einstand * 10000) / 10000 : '';
  $('f-symbol').value = r ? r.symbol || '' : '';
  $('f-spek').checked = r ? !!r.spekulativ : false;
  $('f-these').value = r ? r.these || '' : '';
  $('f-bruch').value = r ? r.bruch || '' : '';
  $('f-geprueft').checked = false;
  $('d-delete').hidden = !r;
  $('d-msg').textContent = ''; $('d-msg').className = 'msg';
  $('sheet').hidden = false; $('sheet-bg').hidden = false; $('sheet').scrollTop = 0;
}
function closeSheet() { $('sheet').hidden = true; $('sheet-bg').hidden = true; editId = null; }
$('d-close').addEventListener('click', closeSheet);
$('sheet-bg').addEventListener('click', closeSheet);
$('btn-new').addEventListener('click', () => openSheet(null));

$('d-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const old = state && state.positionen ? state.positionen.find((p) => p.id === editId) : null;
  const pos = {
    id: editId || '', name: $('f-name').value.trim(), kurz: old && old.name === $('f-name').value.trim() ? old.kurz : $('f-name').value.trim(),
    kategorie: $('f-kat').value, risiko: $('f-risiko').value, symbol: $('f-symbol').value.trim().toUpperCase(), isin: old ? old.isin : '',
    stueck: Number($('f-stueck').value), einstand: Number($('f-einstand').value), spekulativ: $('f-spek').checked,
    these: $('f-these').value.trim(), bruch: $('f-bruch').value.trim(),
    geprueft: $('f-geprueft').checked ? today() : (old ? old.geprueft : '')
  };
  const msg = $('d-msg'); msg.className = 'msg'; msg.textContent = 'Speichere …';
  try {
    const res = await api({ action: 'save', position: pos }, true);
    state = { ...(state || {}), positionen: res.positionen };
    LS.set('dj_cache', state);
    render(); closeSheet(); toast('Gespeichert');
    if (!old || old.symbol !== pos.symbol) refresh(true);
  } catch (err) { msg.className = 'msg err'; msg.textContent = err.message; }
});

$('d-delete').addEventListener('click', async () => {
  if (!editId) return;
  const btn = $('d-delete');
  if (btn.dataset.confirm !== '1') { btn.dataset.confirm = '1'; btn.textContent = 'Wirklich löschen? Nochmal tippen'; setTimeout(() => { btn.dataset.confirm = ''; btn.textContent = 'Position löschen'; }, 3000); return; }
  try {
    const res = await api({ action: 'delete', id: editId }, true);
    state = { ...(state || {}), positionen: res.positionen };
    LS.set('dj_cache', state); render(); closeSheet(); toast('Gelöscht');
  } catch (err) { $('d-msg').className = 'msg err'; $('d-msg').textContent = err.message; }
  btn.dataset.confirm = ''; btn.textContent = 'Position löschen';
});

/* ================= Aktualisieren & Pull-to-Refresh ================= */
let loading = false;
async function refresh(silent) {
  if (loading || !cfg.url) return;
  loading = true; setPtr('loading');
  try {
    const data = await api({ action: 'all' });
    const fehler = Object.values(data.kurse || {}).filter((k) => k.fehler).length;
    // letzten gültigen Kurs merken, falls Yahoo mal ausfällt
    (data.positionen || []).forEach((p) => {
      const k = data.kurse[p.symbol];
      const alt = state && state.positionen ? state.positionen.find((x) => x.id === p.id) : null;
      p.letzterKurs = k && k.kurs ? k.kurs : alt ? alt.letzterKurs || (state.kurse && state.kurse[alt.symbol] && state.kurse[alt.symbol].kurs) || 0 : 0;
    });
    state = data; LS.set('dj_cache', state); render();
    if (!silent) toast(fehler ? `Aktualisiert – ${fehler} Kurs(e) fehlen` : 'Kurse aktualisiert');
  } catch (err) {
    toast('Fehler: ' + err.message);
  } finally { loading = false; setPtr('idle'); }
}

const ptr = $('ptr'), scroller = $('scroller');
let startY = null, pull = 0;
function setPtr(mode, dist) {
  if (mode === 'loading') { ptr.classList.add('loading'); ptr.style.opacity = 1; ptr.style.transform = 'translateY(0)'; $('ptr-text').textContent = 'Lade Kurse …'; }
  else if (mode === 'pull') { ptr.classList.remove('loading'); ptr.style.opacity = Math.min(1, dist / 60); ptr.style.transform = `translateY(${Math.min(0, dist - 70)}px)`; $('ptr-text').textContent = dist > 70 ? 'Loslassen zum Aktualisieren' : 'Zum Aktualisieren ziehen'; }
  else { ptr.classList.remove('loading'); ptr.style.opacity = 0; ptr.style.transform = 'translateY(-40px)'; scroller.style.transform = ''; }
}
scroller.addEventListener('touchstart', (e) => { if (scroller.scrollTop <= 0 && !loading) startY = e.touches[0].clientY; }, { passive: true });
scroller.addEventListener('touchmove', (e) => {
  if (startY == null) return;
  pull = e.touches[0].clientY - startY;
  if (pull > 0 && scroller.scrollTop <= 0) { const d = Math.min(110, pull * 0.5); scroller.style.transform = `translateY(${d}px)`; setPtr('pull', d); }
}, { passive: true });
scroller.addEventListener('touchend', () => {
  if (startY == null) return;
  const d = Math.min(110, pull * 0.5); startY = null; pull = 0;
  scroller.style.transition = 'transform .2s'; scroller.style.transform = '';
  setTimeout(() => { scroller.style.transition = ''; }, 220);
  if (d > 70) refresh(); else setPtr('idle');
});

/* ================= Einrichtung & Einstellungen ================= */
async function connect(url, token, msgEl) {
  msgEl.className = 'msg'; msgEl.textContent = 'Verbinde …';
  const prev = { ...cfg };
  cfg.url = url.trim(); cfg.token = token.trim();
  try {
    const data = await api({ action: 'all' });
    LS.set('dj_url', cfg.url); LS.set('dj_token', cfg.token);
    state = data; LS.set('dj_cache', state);
    msgEl.className = 'msg ok'; msgEl.textContent = 'Verbunden!';
    render(); show('home');
  } catch (err) {
    Object.assign(cfg, prev);
    msgEl.className = 'msg err'; msgEl.textContent = err.message;
  }
}
$('setup-form').addEventListener('submit', (e) => { e.preventDefault(); connect($('setup-url').value, $('setup-token').value, $('setup-msg')); });
$('set-save').addEventListener('click', () => connect($('set-url').value, $('set-token').value, $('set-msg')));

let toastT;
function toast(t) { const x = $('toast'); x.textContent = t; x.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { x.hidden = true; }, 2600); }

/* ================= Start ================= */
$('set-url').value = cfg.url; $('set-token').value = cfg.token;
if (cfg.url && cfg.token) { show('home'); render(); refresh(true); } else { show('setup'); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && cfg.url && state && Date.now() - new Date(state.zeit || 0).getTime() > 5 * 60e3) refresh(true); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
