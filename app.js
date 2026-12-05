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

/* ================= Zusatzdaten (nur auf diesem Gerät) ================= */
// JPM-Einschätzungen je Position, Wertverlauf, Steuer-Einträge, Sparplan-Einstellungen
let extra = LS.get('dj_extra', {});          // { [id]: { jpm, jpmZiel, jpmDatum } }
let hist = LS.get('dj_hist', null);          // [{ d, w, e, world }]
if (!hist) { hist = [{ d: '2026-12-01', w: 25666.23, e: 22860, world: 129.92 }]; LS.set('dj_hist', hist); }
let tax = LS.get('dj_tax', { freibetrag: 1000, eintraege: [] });
let plan = LS.get('dj_plan', { rate: 50, ziele: { world: 70, em: 15, europe: 15 } });
const jpmOf = (p) => ({
  jpm: p.jpm || (extra[p.id] && extra[p.id].jpm) || '',
  jpmZiel: Number(p.jpmZiel || (extra[p.id] && extra[p.id].jpmZiel)) || 0,
  jpmDatum: p.jpmDatum || (extra[p.id] && extra[p.id].jpmDatum) || ''
});

// Länder: Aktien über die ISIN, ETFs über ungefähre Indexgewichte (Näherung, Stand 2026)
const ISIN_LAND = { US: 'USA', DK: 'Dänemark', DE: 'Deutschland', NL: 'Niederlande', FR: 'Frankreich', GB: 'Großbritannien', CH: 'Schweiz', JP: 'Japan', CA: 'Kanada', SE: 'Schweden', TW: 'Taiwan', KR: 'Südkorea', CN: 'China', IT: 'Italien', ES: 'Spanien', IE: 'Irland', FI: 'Finnland', NO: 'Norwegen', AU: 'Australien', BE: 'Belgien', AT: 'Österreich' };
const ETF_LAENDER = {
  'IE00B4L5Y983': { USA: 72, Japan: 5, 'Großbritannien': 3.5, Kanada: 3, Frankreich: 2.5, Schweiz: 2.5, Deutschland: 2, Australien: 1.5, Niederlande: 1.2 }, // MSCI World
  'IE00B4K48X80': { 'Großbritannien': 22, Frankreich: 16, Schweiz: 15, Deutschland: 14, Niederlande: 7, Spanien: 4.5, Schweden: 5, 'Dänemark': 4, Italien: 4 }, // MSCI Europe
  'IE00B1YZSC51': { 'Großbritannien': 22, Frankreich: 16, Schweiz: 15, Deutschland: 14, Niederlande: 7, Spanien: 4.5, Schweden: 5, 'Dänemark': 4, Italien: 4 },
  'IE00BKM4GZ66': { China: 25, Indien: 20, Taiwan: 19, 'Südkorea': 11, Brasilien: 4, 'Saudi-Arabien': 3.5, 'Südafrika': 3, Mexiko: 2 } // MSCI EM IMI
};
const ETF_REST = { 'IE00B4L5Y983': 'Sonstige Industrieländer', 'IE00B4K48X80': 'Sonstige Europa', 'IE00B1YZSC51': 'Sonstige Europa', 'IE00BKM4GZ66': 'Sonstige Schwellenländer' };
const KONTINENT = {
  USA: 'Nordamerika', Kanada: 'Nordamerika', Mexiko: 'Nordamerika',
  Brasilien: 'Südamerika',
  Deutschland: 'Europa', Frankreich: 'Europa', 'Großbritannien': 'Europa', Schweiz: 'Europa', Niederlande: 'Europa', Spanien: 'Europa', Schweden: 'Europa', 'Dänemark': 'Europa', Italien: 'Europa', Irland: 'Europa', Finnland: 'Europa', Norwegen: 'Europa', Belgien: 'Europa', 'Österreich': 'Europa', 'Sonstige Europa': 'Europa', 'Sonstige Industrieländer': 'Europa',
  Japan: 'Asien', China: 'Asien', Indien: 'Asien', Taiwan: 'Asien', 'Südkorea': 'Asien', 'Saudi-Arabien': 'Asien', 'Sonstige Schwellenländer': 'Asien',
  'Südafrika': 'Afrika', Australien: 'Ozeanien'
};
// KI-Abhängigkeit: geschätzter Anteil des Geschäfts/Index, der vom KI-Boom abhängt (in %, pro Position änderbar)
const KI_DEFAULT = {
  IE00B4L5Y983: 25, IE00B4K48X80: 8, IE00B1YZSC51: 8, IE00BKM4GZ66: 25, // World, Europe, EM (KI-lastige Indexschwergewichte)
  US67066G1040: 90, US02079K3059: 50, US0231351067: 40, US0320951017: 40, US65339F1012: 15, US92826C8394: 5, US7731211089: 5, DK0062498333: 0, US67577C1053: 0
};
const kiOf = (r) => { const e = extra[r.id]; if (e && e.ki != null && e.ki !== '') return Number(e.ki); if (r.kategorie === 'Krypto') return 0; return KI_DEFAULT[(r.isin || '').toUpperCase()] ?? 0; };
function kiStats(c) {
  const rows = c.rows.map((r) => ({ r, ki: kiOf(r), eur: (r.wert * kiOf(r)) / 100 })).sort((a, b) => b.eur - a.eur);
  const eur = rows.reduce((a, x) => a + x.eur, 0);
  return { rows, eur, pct: c.total ? (eur / c.total) * 100 : 0 };
}

function laenderOf(r) {
  if (r.kategorie === 'Krypto') return { 'Ohne Land (Krypto)': 100 };
  const isin = (r.isin || '').toUpperCase();
  if (ETF_LAENDER[isin]) { const m = { ...ETF_LAENDER[isin] }; const rest = 100 - Object.values(m).reduce((a, b) => a + b, 0); if (rest > 0) m[ETF_REST[isin] || 'Sonstige'] = rest; return m; }
  if (r.kategorie === 'ETF') return { 'Unbekannt (ETF)': 100 };
  return { [ISIN_LAND[isin.slice(0, 2)] || 'Unbekannt']: 100 };
}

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
      ...p, ...jpmOf(p), kurs, vortag, kursFehler: k.fehler || (!k.kurs ? 'Kein Kurs' : ''), wert,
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

const RCAT = { Gewicht: '#4f8cff', Verlust: '#ff6b5b', Schwankung: '#f5b942', Spekulation: '#f7931a', Buchgewinn: '#3ddc84', These: '#9aa0b0', 'JP Morgan': '#c77dff' };
function riskOf(r) {
  let score = 0; const why = [], parts = [];
  const add = (cat, pts, text) => { score += pts; why.push(text); parts.push({ cat, pts, text }); };
  const einzel = r.kategorie !== 'ETF';
  if (einzel && r.anteil > 10) add('Gewicht', 25, 'über 10 % Gewicht');
  else if (einzel && r.anteil > 7) add('Gewicht', 15, 'über 7 % Gewicht');
  if (r.perf <= -30) add('Verlust', 30, 'über 30 % im Minus');
  else if (r.perf <= -15) add('Verlust', 20, 'über 15 % im Minus');
  else if (r.perf <= -5) add('Verlust', 10, 'im Minus');
  if (r.risiko === 'hoch') add('Schwankung', 25, 'hohe Schwankung');
  else if (r.risiko === 'mittel') add('Schwankung', 10, 'mittlere Schwankung');
  if (r.spekulativ) add('Spekulation', 10, 'spekulativ');
  if (r.perf >= 50 && r.anteil >= 5) add('Buchgewinn', 10, 'großer Buchgewinn');
  const tage = r.geprueft ? (Date.now() - new Date(r.geprueft + 'T00:00:00Z').getTime()) / 864e5 : Infinity;
  if (!r.geprueft) add('These', 10, 'These noch nicht geprüft');
  else if (tage > 183) add('These', 10, 'These über 6 Monate alt');
  // JP Morgan: Einstufung und Kursziel (von dir eingetragen)
  if (r.jpm === 'Underweight') add('JP Morgan', 20, 'JPM: Underweight');
  else if (r.jpm === 'Neutral') add('JP Morgan', 5, 'JPM: Neutral');
  if (r.jpmZiel && r.kurs > r.jpmZiel) add('JP Morgan', 10, 'Kurs über JPM-Kursziel');
  const jpmTage = r.jpmDatum ? (Date.now() - new Date(r.jpmDatum + 'T00:00:00Z').getTime()) / 864e5 : 0;
  if (r.jpm && jpmTage > 183) add('JP Morgan', 5, 'JPM-Einschätzung über 6 Monate alt');
  score = Math.min(100, score);
  const status = score >= 50 ? 'Prüfen' : score >= 25 ? 'Beobachten' : 'OK';
  let hint = 'These ab und zu prüfen, sonst nichts tun.';
  if (r.perf <= -20) hint = 'These prüfen: Gilt sie noch? Wenn nein, verkaufen und den Verlust mit Gewinnen verrechnen. Wenn ja, halten.';
  else if (r.spekulativ && r.anteil > 3) hint = 'Spekulativ und über 3 % Gewicht: nicht aufstocken, eventuell reduzieren.';
  else if (r.perf >= 50 && r.anteil >= 6) hint = 'Gewinn absichern: Stop-Loss (z. B. 20 % unter Kurs) oder Teilverkauf erwägen.';
  else if (einzel && r.anteil > 10) hint = 'Klumpenrisiko: nicht weiter aufstocken.';
  else if (r.risiko === 'hoch') hint = 'Starke Schwankung: Position klein halten und die These eng verfolgen.';
  if (r.jpm === 'Underweight' && r.perf > -20) hint = 'JP Morgan rät zum Untergewichten: These besonders kritisch prüfen und nicht aufstocken.';
  let jpmText = '';
  if (r.jpm) {
    jpmText = r.jpm + (r.jpmZiel ? ' · Ziel ' + eur(r.jpmZiel) + (r.kurs ? ' (' + sPct((r.jpmZiel / r.kurs - 1) * 100) + ' Potenzial)' : '') : '') + ' · Stand ' + dDate(r.jpmDatum);
  } else if (r.kategorie === 'Aktie') jpmText = '— noch nicht eingetragen';
  return { id: r.id, name: r.name, kurz: r.kurz, kategorie: r.kategorie, perf: r.perf, score, status, why: why.join(' · '), parts, hint, these: r.these, bruch: r.bruch, geprueft: r.geprueft, anteil: r.anteil, jpm: r.jpm, jpmText };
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

  // KI-Abhängigkeit (live mit aktuellen Kursen)
  const ki = kiStats(c);
  $('ki-pct').textContent = c.rows.length ? pct1(ki.pct) : '—';
  $('ki-pct').style.color = ki.pct > 40 ? 'var(--red)' : ki.pct > 25 ? 'var(--amber)' : 'var(--green)';
  $('ki-eur').textContent = c.rows.length ? `${eur0(ki.eur)} deines Depots hängen am KI-Boom. Fallen KI-Werte um 30 %, wären das ca. −${eur0(ki.eur * 0.3)}.` : '';
  $('ki-bar').style.width = Math.min(100, ki.pct) + '%';
  $('ki-bar').style.background = $('ki-pct').style.color;
  const kl2 = $('ki-list'); kl2.replaceChildren();
  ki.rows.filter((x) => x.eur > 0).slice(0, 6).forEach((x) => {
    const row = el('div', 'wrow'); const bar = el('div', 'wbar'); const fill = el('i');
    fill.style.width = (ki.eur ? (x.eur / ki.eur) * 100 : 0) + '%'; fill.style.background = 'var(--c-etf)';
    bar.append(fill); row.append(el('span', 'n', (x.r.kurz || x.r.name) + ' · ' + x.ki + ' %'), bar, el('span', 'p', pct1(ki.eur ? (x.eur / ki.eur) * 100 : 0)));
    row.addEventListener('click', () => openSheet(x.r.id)); kl2.append(row);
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

  // Risiko-Tab
  renderRisk(c);

  renderAnalyse(c);
}

/* ================= Analyse ================= */
function kv(label, value, cls) { const li = el('li'); li.append(el('span', null, label), el('span', 'val ' + (cls || ''), value)); return li; }
const pc = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');

function renderAnalyse(c) {
  if (!c.rows.length) return;
  // --- Vergleich mit dem MSCI World ---
  const world = c.rows.find((r) => r.id === 'world');
  const grp = (f) => { const rs = c.rows.filter(f); const w = rs.reduce((a, r) => a + r.wert, 0); const g = rs.reduce((a, r) => a + r.gewinn, 0); return w - g ? (g / (w - g)) * 100 : 0; };
  const bm = $('bm-list'); bm.replaceChildren();
  bm.append(kv('Gesamtes Depot', sPct(c.gewinnPct), pc(c.gewinnPct)));
  if (world) bm.append(kv('Dein MSCI-World-ETF', sPct(world.perf), pc(world.perf)));
  bm.append(kv('Alle ETFs', sPct(grp((r) => r.kategorie === 'ETF')), pc(grp((r) => r.kategorie === 'ETF'))));
  const ez = grp((r) => r.kategorie !== 'ETF');
  bm.append(kv('Einzelaktien + Krypto', sPct(ez), pc(ez)));
  const first = hist[0];
  if (first && world && first.world && first.w) {
    const dDepot = ((c.gewinn - (first.w - first.e)) / first.w) * 100;
    const dWorld = (world.kurs / first.world - 1) * 100;
    bm.append(kv('Depot seit ' + dDate(first.d), sPct(dDepot), pc(dDepot)));
    bm.append(kv('MSCI World seit ' + dDate(first.d), sPct(dWorld), pc(dWorld)));
  }
  const diff = world ? ez - world.perf : 0;
  $('bm-fazit').textContent = !world ? '' : diff >= 0
    ? `Deine Einzelwerte liegen ${sPct(diff).replace('+', '')}-Punkte vor deinem World-ETF. Regel: Nach 3–5 Jahren vergleichen.`
    : `Deine Einzelwerte liegen ${sPct(diff).replace('−', '')}-Punkte hinter deinem World-ETF. Regel: Liegen sie nach 3–5 Jahren noch zurück, schrittweise in ETFs umschichten.`;

  // --- Wertverlauf ---
  drawChart();

  // --- Länder ---
  const land = {};
  c.rows.forEach((r) => { Object.entries(laenderOf(r)).forEach(([l, p]) => { land[l] = (land[l] || 0) + (r.wert * p) / 100; }); });
  const lr = Object.entries(land).map(([l, w]) => ({ l, a: c.total ? (w / c.total) * 100 : 0 })).sort((a, b) => b.a - a.a);
  const lw = $('land-list'); lw.replaceChildren();
  const lmax = Math.max(1, ...lr.map((x) => x.a));
  lr.forEach((x) => {
    if (x.a < 0.5 && x.l !== 'Sonstige') return;
    const row = el('div', 'wrow'); const bar = el('div', 'wbar'); const fill = el('i');
    fill.style.width = (x.a / lmax) * 100 + '%'; fill.style.background = x.l === 'USA' ? 'var(--amber)' : 'var(--c-etf)';
    bar.append(fill); row.append(el('span', 'n', x.l), bar, el('span', 'p', pct1(x.a))); lw.append(row);
  });
  // Kontinente
  const kont = {};
  lr.forEach((x) => { const k = x.l.startsWith('Ohne Land') ? 'Ohne Kontinent (Krypto)' : KONTINENT[x.l] || 'Unbekannt'; kont[k] = (kont[k] || 0) + x.a; });
  const KC = { Nordamerika: '#f5b942', Europa: '#4f8cff', Asien: '#3ddc84', 'Südamerika': '#c77dff', Afrika: '#ff8fab', Ozeanien: '#2ec4b6', 'Ohne Kontinent (Krypto)': '#f7931a', Unbekannt: '#9aa0b0' };
  const kl = $('kont-list'); kl.replaceChildren();
  const kr = Object.entries(kont).sort((a, b) => b[1] - a[1]);
  const stack = $('kont-stack'); stack.replaceChildren();
  kr.forEach(([k, a]) => {
    const seg = el('i'); seg.style.width = a + '%'; seg.style.background = KC[k] || '#9aa0b0'; stack.append(seg);
    const li = el('li'); const sw = el('span', 'sw'); sw.style.background = KC[k] || '#9aa0b0';
    li.append(sw, el('span', null, k), el('span', 'val', pct1(a))); kl.append(li);
  });
  const usa = (lr.find((x) => x.l === 'USA') || { a: 0 }).a;
  $('land-fazit').textContent = usa > 65 ? `USA-Anteil ${pct1(usa)}: starkes Klumpenrisiko USA. Neues Geld eher in Europa/EM.` : `USA-Anteil ${pct1(usa)}. Der MSCI World allein hätte etwa 72 %.`;

  // --- Sparplan ---
  const ids = ['world', 'em', 'europe'];
  const etf = ids.map((id) => c.rows.find((r) => r.id === id)).filter(Boolean);
  const etfSum = etf.reduce((a, r) => a + r.wert, 0);
  const zSum = ids.reduce((a, id) => a + (Number(plan.ziele[id]) || 0), 0) || 1;
  const nach = etfSum + plan.rate;
  const gaps = etf.map((r) => ({ r, ziel: (Number(plan.ziele[r.id]) || 0) / zSum, gap: Math.max(0, (nach * (Number(plan.ziele[r.id]) || 0)) / zSum - r.wert) }));
  const gSum = gaps.reduce((a, g) => a + g.gap, 0) || 1;
  const sp = $('plan-list'); sp.replaceChildren();
  let verteilt = 0;
  gaps.forEach((g, i) => {
    let betrag = Math.round(((plan.rate * g.gap) / gSum) / 5) * 5;
    if (i === gaps.length - 1) betrag = Math.max(0, plan.rate - verteilt);
    verteilt += betrag;
    const ist = etfSum ? (g.r.wert / etfSum) * 100 : 0;
    const li = kv(`${g.r.kurz} · ist ${pct1(ist)}, Ziel ${pct1(g.ziel * 100)}`, eur0(betrag), betrag ? 'pos' : 'muted');
    sp.append(li);
  });
  $('plan-head').textContent = `Nächste Rate: ${eur0(plan.rate)} – so aufteilen:`;

  // --- Steuer ---
  renderTax(c);
}

let range = LS.get('dj_range', '3M');
const YRANGE = { '1W': '1mo', '2W': '1mo', '3M': '3mo', '1J': '1y', '5J': '5y' };
const remote = {}, remoteFail = {};
['1mo', '3mo', '1y', '5y'].forEach((r) => { const c = LS.get('dj_verlauf_' + r, null); if (c && Date.now() - new Date(c.zeit).getTime() < 6 * 3600e3) remote[r] = c; });
async function loadVerlauf(r) {
  remoteFail[r] = 'lädt';
  try {
    const data = await api({ action: 'verlauf', range: r });
    if (!data.punkte) throw new Error('keine Daten');
    remote[r] = data; LS.set('dj_verlauf_' + r, data); delete remoteFail[r];
    render();
  } catch (err) { remoteFail[r] = err.message; drawChart(); }
}
const RANGES = { '1W': 7, '2W': 14, '3M': 91, '1J': 365, '5J': 1826 };
document.querySelectorAll('#ranges button').forEach((b) => b.addEventListener('click', () => { range = b.dataset.r; LS.set('dj_range', range); drawChart(); }));
function drawChart() {
  const svg = $('chart'); svg.replaceChildren();
  const NS = 'http://www.w3.org/2000/svg';
  const W = 320, H = 140, P = 6;
  document.querySelectorAll('#ranges button').forEach((b) => b.classList.toggle('active', b.dataset.r === range));
  const von = new Date(Date.now() - RANGES[range] * 864e5).toISOString().slice(0, 10);
  // Echte Verläufe vom Backend (heutige Stückzahlen × historische Kurse); sonst die lokal gespeicherten Tage
  const yr = YRANGE[range];
  const rem = remote[yr];
  if (!rem && !remoteFail[yr]) loadVerlauf(yr);
  const echt = rem && rem.punkte && rem.punkte.length > 1;
  const pts = echt ? rem.punkte.filter((h) => h.d >= von).map((h) => ({ d: h.d, w: h.w, e: 0, world: h.world })) : hist.filter((h) => h.d >= von);
  const chg = $('chart-chg');
  const luecke = echt ? (rem.fehlend && rem.fehlend.length ? ` Ohne: ${rem.fehlend.join(', ')}.` : '') + ' Berechnet mit deinen heutigen Stückzahlen.'
    : (remoteFail[yr] === 'lädt' ? ' Lade Kursverlauf …' : hist.length && hist[0].d > von ? ` Daten gibt es erst seit ${dDate(hist[0].d)} (Backend-Verlauf noch nicht eingerichtet).` : '');
  if (pts.length < 2) { chg.textContent = ''; $('chart-info').textContent = `Für diesen Zeitraum ist erst ${pts.length} Tag gespeichert – ab jetzt kommt bei jeder Aktualisierung ein Tag dazu.${luecke}`; return; }
  const s0 = pts[0], s1 = pts[pts.length - 1];
  const dG = (s1.w - s1.e) - (s0.w - s0.e), dP = s0.w ? (dG / s0.w) * 100 : 0;
  // Beide Linien in % seit Beginn des Zeitraums: Depot ohne Einzahlungen, MSCI World über den ETF-Kurs
  const dep = pts.map((p) => (s0.w ? (((p.w - p.e) - (s0.w - s0.e)) / s0.w) * 100 : 0));
  const hatWorld = pts.every((p) => p.world) && s0.world;
  const wld = hatWorld ? pts.map((p) => (p.world / s0.world - 1) * 100) : [];
  const all = [0, ...dep, ...wld];
  let min = Math.min(...all), max = Math.max(...all);
  const pad = Math.max(0.5, (max - min) * 0.1); min -= pad; max += pad;
  const x = (i) => P + (i / (pts.length - 1)) * (W - 2 * P);
  const y = (v) => H - P - ((v - min) / (max - min)) * (H - 2 * P);
  const path = (arr) => arr.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
  const mk = (d, stroke, dash, w) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', stroke); p.setAttribute('stroke-width', w || '2'); p.setAttribute('stroke-linejoin', 'round'); if (dash) p.setAttribute('stroke-dasharray', '3 4'); svg.append(p); };
  mk(`M${P} ${y(0).toFixed(1)} L${W - P} ${y(0).toFixed(1)}`, 'var(--line)', true, '1');
  mk(path(dep), 'var(--green)', false, '2.5');
  if (hatWorld) mk(path(wld), 'var(--c-etf)', false, '2');
  const dW = hatWorld ? wld[wld.length - 1] : null;
  chg.replaceChildren(
    badge('Depot ' + sPct(dP), dP),
    ...(hatWorld ? [el('span', null, ' '), Object.assign(badge('MSCI World ' + sPct(dW), dW), { style: 'color: var(--c-etf); background: rgba(79,140,255,.14)' })] : [])
  );
  const lg = el('div', 'lgrow');
  const item = (col, t) => { const sp = el('span', 'lg'); const sw = el('span', 'sw'); sw.style.background = col; sp.append(sw, document.createTextNode(t)); return sp; };
  lg.append(item('var(--green)', echt ? 'Deine heutigen Positionen' : 'Dein Depot (ohne Einzahlungen)'));
  if (hatWorld) lg.append(item('var(--c-etf)', 'MSCI World'));
  chg.append(lg);
  const a = pts[0], b = pts[pts.length - 1];
  const vorne = hatWorld ? (dP >= dW ? ` Du liegst ${sPct(dP - dW).replace('+', '')}-Punkte vorne.` : ` Du liegst ${sPct(dP - dW).replace('−', '')}-Punkte hinten.`) : '';
  $('chart-info').textContent = `${dDate(a.d)} → ${dDate(b.d)}: Wert ${eur0(a.w)} → ${eur0(b.w)}, ${echt ? 'Veränderung' : 'Kursgewinn'} ${sEur(dG)}.${vorne}${luecke}`;
}

function saveSnapshot(c) {
  if (!c.rows.length || c.rows.some((r) => r.kursFehler)) return;
  const world = c.rows.find((r) => r.id === 'world');
  const snap = { d: today(), w: Math.round(c.total * 100) / 100, e: Math.round((c.total - c.gewinn) * 100) / 100, world: world ? world.kurs : 0 };
  const i = hist.findIndex((h) => h.d === snap.d);
  if (i >= 0) hist[i] = snap; else hist.push(snap);
  hist.sort((p, q) => (p.d < q.d ? -1 : 1));
  LS.set('dj_hist', hist);
}

function renderTax(c) {
  const jahr = String(new Date().getFullYear());
  const es = tax.eintraege.filter((e) => String(e.datum).slice(0, 4) === jahr);
  const aktien = es.filter((e) => e.art === 'Aktie').reduce((a, e) => a + Number(e.gewinn), 0);
  const etfG = es.filter((e) => e.art === 'ETF').reduce((a, e) => a + Number(e.gewinn), 0);
  const div = es.filter((e) => e.art === 'Dividende').reduce((a, e) => a + Number(e.gewinn), 0);
  // Aktienverluste nur mit Aktiengewinnen verrechenbar; Aktien-ETFs: 30 % Teilfreistellung
  const sonst = etfG * 0.7 + div;
  const steuerpfl = Math.max(0, aktien) + sonst;
  const genutzt = Math.max(0, Math.min(tax.freibetrag, steuerpfl));
  const rest = Math.max(0, tax.freibetrag - Math.max(0, steuerpfl));
  $('tax-used').textContent = `${eur0(genutzt)} von ${eur0(tax.freibetrag)} genutzt`;
  $('tax-bar').style.width = Math.min(100, (genutzt / (tax.freibetrag || 1)) * 100) + '%';
  const tl = $('tax-list'); tl.replaceChildren();
  tl.append(kv('Noch steuerfrei ' + jahr, eur0(rest), rest ? 'pos' : 'neg'));
  if (aktien < 0) tl.append(kv('Aktienverlust (nur mit Aktiengewinnen verrechenbar)', eur0(aktien), 'neg'));
  const world = c.rows.find((r) => r.id === 'world');
  if (world && rest > 0 && world.gewinn > 0) {
    const brutto = Math.min(world.gewinn, rest / 0.7);
    tl.append(kv('Davon über World-ETF realisierbar*', eur0(brutto) + ' Gewinn', 'pos'));
  }
  const el2 = $('tax-entries'); el2.replaceChildren();
  es.slice().reverse().forEach((e) => {
    const b = el('button', 'mini'); b.style.width = '100%';
    b.append(el('span', null, `${dDate(e.datum)} · ${e.name} (${e.art})`), el('span', 'badge ' + pc(Number(e.gewinn)), sEur(Number(e.gewinn))));
    b.addEventListener('click', () => {
      if (b.dataset.c !== '1') { b.dataset.c = '1'; b.firstChild.textContent = 'Nochmal tippen zum Löschen'; setTimeout(() => render(), 2500); return; }
      tax.eintraege = tax.eintraege.filter((x) => x !== e); LS.set('dj_tax', tax); render();
    });
    el2.append(b);
  });
  if (!es.length) el2.append(el('p', 'empty', 'Noch keine Verkäufe oder Dividenden eingetragen.'));
}

$('tax-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const g = Number($('t-gewinn').value);
  if (!$('t-name').value.trim() || !isFinite(g)) return;
  tax.eintraege.push({ datum: $('t-datum').value || today(), name: $('t-name').value.trim(), art: $('t-art').value, gewinn: g });
  LS.set('dj_tax', tax); $('t-name').value = ''; $('t-gewinn').value = ''; render(); toast('Eingetragen');
});

$('plan-form').addEventListener('submit', (e) => {
  e.preventDefault();
  plan = { rate: Number($('p-rate').value) || 0, ziele: { world: Number($('p-world').value) || 0, em: Number($('p-em').value) || 0, europe: Number($('p-europe').value) || 0 } };
  tax.freibetrag = Number($('p-frei').value) || 0;
  LS.set('dj_plan', plan); LS.set('dj_tax', tax); render(); toast('Gespeichert');
});

function scoreBar(parts) {
  const bar = el('div', 'sbar');
  parts.forEach((p) => { const i = el('i'); i.style.width = Math.min(100, p.pts) + '%'; i.style.background = RCAT[p.cat]; bar.append(i); });
  return bar;
}
function riskDetails(r, box) {
  box.append(el('span', 'risk-hint', r.hint));
  if (r.parts.length) {
    const ul = el('ul', 'parts');
    r.parts.forEach((p) => { const li = el('li'); const sw = el('span', 'sw'); sw.style.background = RCAT[p.cat]; li.append(sw, el('span', null, p.text), el('span', 'val', '+' + p.pts)); ul.append(li); });
    box.append(ul);
  }
  const line = (label, text) => { const q = el('span', 'risk-line'); q.append(el('b', null, label + ' '), document.createTextNode(text || '— noch nicht eingetragen')); box.append(q); };
  line('These:', r.these); line('Bricht, wenn:', r.bruch);
  if (r.jpmText) line('JP Morgan:', r.jpmText);
  box.append(el('span', 'risk-line', 'Zuletzt geprüft: ' + dDate(r.geprueft)));
}
function riskCard(r) {
  const card = el('div', 'risk'); card.style.borderLeftColor = statusColor(r.status);
  const head = el('div', 'risk-head');
  head.append(el('span', 'risk-name', r.name), el('span', 'badge ' + statusCls(r.status), r.status + ' · ' + r.score));
  card.append(head, scoreBar(r.parts));
  riskDetails(r, card);
  return card;
}
function riskRow(r) {
  const wrap = el('div', 'rrow');
  const top = el('button', 'rrow-top');
  const dot = el('span', 'dot'); dot.style.background = statusColor(r.status); dot.style.marginLeft = '0';
  const nm = el('span', 'rrow-name', r.kurz || r.name);
  const sc = el('span', 'rrow-score ' + statusCls(r.status), String(r.score));
  const chev = el('span', 'chev', '›');
  top.append(dot, nm, scoreBar(r.parts), sc, chev);
  const det = el('div', 'rrow-det'); det.hidden = true;
  riskDetails(r, det);
  const edit = el('button', 'btn small', 'Position öffnen'); edit.addEventListener('click', () => openSheet(r.id)); det.append(edit);
  top.addEventListener('click', () => { det.hidden = !det.hidden; wrap.classList.toggle('open', !det.hidden); });
  wrap.append(top, det);
  return wrap;
}

// Branchen: Aktien per ISIN, ETFs mit ungefähren Indexgewichten (Näherung)
const BRANCHE = { US92826C8394: 'Finanzen', US02079K3059: 'Tech & Kommunikation', US0320951017: 'Tech & Kommunikation', US0231351067: 'Konsum', US65339F1012: 'Versorger', DK0062498333: 'Gesundheit', US67066G1040: 'Tech & Kommunikation', US7731211089: 'Industrie & Raumfahrt', US67577C1053: 'Gesundheit' };
const ETF_BRANCHEN = {
  IE00B4L5Y983: { 'Tech & Kommunikation': 34, Finanzen: 16, Gesundheit: 10, 'Industrie & Raumfahrt': 11, Konsum: 16, Energie: 4, Versorger: 3 },
  IE00B4K48X80: { Finanzen: 22, 'Industrie & Raumfahrt': 17, Gesundheit: 14, Konsum: 18, 'Tech & Kommunikation': 11, Energie: 5, Versorger: 4 },
  IE00BKM4GZ66: { 'Tech & Kommunikation': 33, Finanzen: 22, Konsum: 17, 'Industrie & Raumfahrt': 8, Rohstoffe: 7, Energie: 4 }
};
ETF_BRANCHEN.IE00B1YZSC51 = ETF_BRANCHEN.IE00B4K48X80;
function branchenOf(r) {
  if (r.kategorie === 'Krypto') return { Krypto: 100 };
  const isin = (r.isin || '').toUpperCase();
  if (ETF_BRANCHEN[isin]) { const m = { ...ETF_BRANCHEN[isin] }; const rest = 100 - Object.values(m).reduce((a, b) => a + b, 0); if (rest > 0) m.Sonstige = rest; return m; }
  return { [BRANCHE[isin] || 'Sonstige']: 100 };
}
// Faustregel für den Krisentest: wie stark eine Position bei -20 % Markt ungefähr fällt
const KRISE = (r) => (r.kategorie === 'Krypto' ? 2.5 : r.kategorie === 'ETF' ? 1 : r.risiko === 'hoch' ? 1.6 : r.risiko === 'mittel' ? 1.2 : 0.9);

function renderRisk(c) {
  // Kennzahlen
  const verteil = (fn) => { const m = {}; c.rows.forEach((r) => Object.entries(fn(r)).forEach(([k, p]) => { m[k] = (m[k] || 0) + (r.wert * p) / 100; })); return Object.entries(m).map(([k, w]) => ({ k, a: c.total ? (w / c.total) * 100 : 0 })).sort((a, b) => b.a - a.a); };
  const br = verteil(branchenOf), la = verteil(laenderOf);
  const tech = (br.find((x) => x.k === 'Tech & Kommunikation') || { a: 0 }).a;
  const usa = (la.find((x) => x.k === 'USA') || { a: 0 }).a;
  const einzelMax = c.rows.filter((r) => r.kategorie !== 'ETF').sort((a, b) => b.anteil - a.anteil)[0];
  const krise = c.rows.reduce((a, r) => a + r.wert * 0.2 * KRISE(r), 0);
  const km = $('risk-kpis'); km.replaceChildren();
  const kpi = (label, value, bad, sub) => { const d = el('div', 'stat'); d.append(el('span', null, label), el('b', bad ? 'neg' : null, value)); if (sub) d.append(el('span', null, sub)); km.append(d); };
  kpi('Krisentest: Markt −20 %', '−' + eur0(krise), false, 'ca. ' + pct1(c.total ? (krise / c.total) * 100 : 0) + ' deines Depots');
  kpi('Spekulativ', pct1(c.spek), c.spek > 10, 'Ziel max. 10 %');
  kpi('USA-Anteil', pct1(usa), usa > 65, 'Warnung ab 65 %');
  kpi('Tech & Kommunikation', pct1(tech), tech > 35, 'Warnung ab 35 %');
  const kiS = kiStats(c);
  kpi('KI-Abhängigkeit', pct1(kiS.pct), kiS.pct > 40, 'Warnung ab 40 %');
  if (einzelMax) kpi('Größte Einzelposition', pct1(einzelMax.anteil), einzelMax.anteil > 10, einzelMax.kurz || einzelMax.name);
  // Echte Kennzahlen aus den Kursverläufen (Backend-Aktion "verlauf")
  ['1y', '5y'].forEach((r) => { if (!remote[r] && !remoteFail[r]) loadVerlauf(r); });
  const statsOf = (pts, perYear) => {
    if (!pts || pts.length < 10) return null;
    const ret = (key) => pts.slice(1).map((p, i) => p[key] / pts[i][key] - 1);
    const vol = (arr) => { const m = arr.reduce((a, b) => a + b, 0) / arr.length; return Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / (arr.length - 1)) * Math.sqrt(perYear) * 100; };
    const dd = (key) => { let peak = -Infinity, worst = 0; pts.forEach((p) => { peak = Math.max(peak, p[key]); worst = Math.min(worst, p[key] / peak - 1); }); return worst * 100; };
    return { vol: vol(ret('w')), volW: vol(ret('world')), dd: dd('w'), ddW: dd('world') };
  };
  const j1 = statsOf(remote['1y'] && remote['1y'].punkte, 252), j5 = statsOf(remote['5y'] && remote['5y'].punkte, 52);
  if (j1) kpi('Schwankung (1 Jahr)', pct1(j1.vol), j1.vol > j1.volW * 1.3, 'MSCI World: ' + pct1(j1.volW));
  else kpi('Schwankung (1 Jahr)', '—', false, 'erscheint nach dem Backend-Update');
  if (j5) kpi('Max. Rückgang (5 Jahre)', pct1(j5.dd).replace('-', '−'), j5.dd < j5.ddW * 1.3, 'MSCI World: ' + pct1(j5.ddW).replace('-', '−'));
  else kpi('Max. Rückgang (5 Jahre)', '—', false, 'erscheint nach dem Backend-Update');
  kpi('Positionen „Prüfen“', String(c.risiko.filter((r) => r.status === 'Prüfen').length), false, 'von ' + c.risiko.length);

  // To-dos
  const todos = [];
  c.risiko.filter((r) => r.perf <= -20).forEach((r) => todos.push({ p: 1, t: `${r.kurz || r.name}: These prüfen – ${sPct(r.perf)} seit Kauf. Gilt sie noch? Wenn nein, verkaufen und Verlust verrechnen.`, id: r.id }));
  c.risiko.filter((r) => r.jpm === 'Underweight').forEach((r) => todos.push({ p: 1, t: `${r.kurz || r.name}: JP Morgan rät zum Untergewichten – nicht aufstocken.`, id: r.id }));
  if (c.spek > 10) todos.push({ p: 1, t: `Spekulativer Anteil ${pct1(c.spek)} – über 10 %: spekulative Werte nicht aufstocken.` });
  c.risiko.filter((r) => r.perf >= 50 && r.anteil >= 6).forEach((r) => todos.push({ p: 2, t: `${r.kurz || r.name}: ${sPct(r.perf)} im Plus bei ${pct1(r.anteil)} – Gewinn absichern (Stop-Loss oder Teilverkauf) erwägen.`, id: r.id }));
  if (usa > 65 || tech > 35) todos.push({ p: 2, t: `Klumpen: ${usa > 65 ? 'USA ' + pct1(usa) : ''}${usa > 65 && tech > 35 ? ', ' : ''}${tech > 35 ? 'Tech ' + pct1(tech) : ''} – neues Geld nicht in US-Tech-Einzelwerte.` });
  const kiP = kiStats(c).pct;
  if (kiP > 40) todos.push({ p: 2, t: `KI-Abhängigkeit ${pct1(kiP)} – über 40 %: neues Geld nicht in KI-Werte, eher in Europa/EM oder andere Branchen.` });
  const ohneThese = c.risiko.filter((r) => !r.geprueft).length;
  if (ohneThese) todos.push({ p: 3, t: `${ohneThese} Thesen noch nie geprüft – einmal durchgehen und „These heute geprüft“ abhaken.` });
  const ohneJpm = c.rows.filter((r) => r.kategorie === 'Aktie' && !r.jpm).length;
  if (ohneJpm) todos.push({ p: 3, t: `JP-Morgan-Einstufung für ${ohneJpm} Aktien eintragen.` });
  const tl = $('todo-list'); tl.replaceChildren();
  todos.sort((a, b) => a.p - b.p).slice(0, 6).forEach((x) => {
    const b = el('button', 'todo'); const d = el('span', 'dot'); d.style.marginLeft = '0';
    d.style.background = x.p === 1 ? 'var(--red)' : x.p === 2 ? 'var(--amber)' : 'var(--muted)';
    b.append(d, el('span', null, x.t)); if (x.id) b.addEventListener('click', () => openSheet(x.id)); tl.append(b);
  });
  if (!todos.length) tl.append(el('p', 'empty', 'Nichts zu tun – alles im grünen Bereich.'));

  // Branchen
  const bl = $('branche-list'); bl.replaceChildren();
  const bmax = Math.max(1, ...br.map((x) => x.a));
  br.forEach((x) => {
    const row = el('div', 'wrow'); const bar = el('div', 'wbar'); const fill = el('i');
    fill.style.width = (x.a / bmax) * 100 + '%'; fill.style.background = x.k === 'Tech & Kommunikation' && x.a > 35 ? 'var(--amber)' : 'var(--c-etf)';
    bar.append(fill); row.append(el('span', 'n', x.k), bar, el('span', 'p', pct1(x.a))); bl.append(row);
  });

  // Legende + kompakte Liste
  const lg = $('rcat-legend'); lg.replaceChildren();
  Object.entries(RCAT).forEach(([k, col]) => { const s = el('span', 'lg'); const sw = el('span', 'sw'); sw.style.background = col; s.append(sw, document.createTextNode(k)); lg.append(s); });
  const rl = $('risk-list'); rl.replaceChildren();
  c.risiko.forEach((r) => rl.append(riskRow(r)));
}

/* ================= Navigation ================= */
let current = 'home';
function show(view) {
  ['setup', 'home', 'pos', 'risk', 'analyse', 'settings'].forEach((v) => { $('view-' + v).hidden = v !== view; });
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
  $('f-ki').value = r ? kiOf(r) : '';
  $('f-jpm').value = r ? r.jpm || '' : '';
  $('f-jpm-ziel').value = r && r.jpmZiel ? r.jpmZiel : '';
  $('f-jpm-datum').value = r ? r.jpmDatum || '' : '';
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
    geprueft: $('f-geprueft').checked ? today() : (old ? old.geprueft : ''),
    jpm: $('f-jpm').value, jpmZiel: Number($('f-jpm-ziel').value) || 0,
    jpmDatum: $('f-jpm-datum').value || ($('f-jpm').value ? today() : '')
  };
  const msg = $('d-msg'); msg.className = 'msg'; msg.textContent = 'Speichere …';
  try {
    const res = await api({ action: 'save', position: pos }, true);
    const sid = pos.id || ((res.positionen || []).find((p) => p.name === pos.name) || {}).id;
    if (sid) { extra[sid] = { jpm: pos.jpm, jpmZiel: pos.jpmZiel, jpmDatum: pos.jpmDatum, ki: $('f-ki').value === '' ? null : Number($('f-ki').value) }; LS.set('dj_extra', extra); }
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
    state = data; LS.set('dj_cache', state); saveSnapshot(compute(state)); render();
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
$('p-rate').value = plan.rate; $('p-world').value = plan.ziele.world; $('p-em').value = plan.ziele.em; $('p-europe').value = plan.ziele.europe;
$('p-frei').value = tax.freibetrag; $('t-datum').value = today();
if (cfg.url && cfg.token) { show('home'); render(); refresh(true); } else { show('setup'); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && cfg.url && state && Date.now() - new Date(state.zeit || 0).getTime() > 5 * 60e3) refresh(true); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
