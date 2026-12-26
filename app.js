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
const sEur0 = (v) => sign(v) + fEur0.format(Math.abs(v));
const sPct1 = (v) => sign(v) + pct1(Math.abs(v));
const num = (v) => v.toLocaleString('de-DE', { maximumFractionDigits: 8 });
const dDate = (s) => { if (!s) return 'nie'; const p = String(s).slice(0, 10).split('-'); return p.length === 3 ? `${p[2]}.${p[1]}.${p[0]}` : String(s); };
const today = () => new Date().toISOString().slice(0, 10);
const $ = (id) => document.getElementById(id);
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const KAT_COLOR = { ETF: 'var(--c-etf)', Aktie: 'var(--c-aktie)', Krypto: 'var(--c-krypto)' };

/* ================= Zusatzdaten (nur auf diesem Gerät) ================= */
// JPM-Einschätzungen je Position, Wertverlauf, Steuer-Einträge, Sparplan-Einstellungen
// Private Daten (Dividenden, Käufe, Bargeld …) stehen NICHT im Code. Sie kommen mit dem Zugangscode aus der Google-Tabelle.
const PRIV_LEER = { cash: [], kaeufe: {}, kaufSchaetz: {}, realisiert: [], geschlossen: [], zinsen: [], gebuehren: 0, kestBezahlt: 0, steuersatz: 0.26375, vorab: {}, dividenden: [], kiDefault: {}, divDefault: {}, hist: [], weltkurse: {}, risikodaten: null, depotverlauf: [] };
let PRIV = { ...PRIV_LEER, ...LS.get('dj_privat', {}) };
let extra = LS.get('dj_extra', {});          // { [id]: { jpm, jpmZiel, jpmDatum } }
let hist = LS.get('dj_hist', null);          // [{ d, w, e, world }]
if (!hist) hist = PRIV.hist.slice();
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
const kiOf = (r) => { const e = extra[r.id]; if (e && e.ki != null && e.ki !== '') return Number(e.ki); if (r.kategorie === 'Krypto') return 0; return PRIV.kiDefault[(r.isin || '').toUpperCase()] ?? 0; };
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

const RCAT = { Gewicht: '#93a3b5', Verlust: '#f08a72', Schwankung: '#e3c68c', Spekulation: '#b5562f', Buchgewinn: '#7fd1a0', These: '#6d6857', 'JP Morgan': '#b99ad6' };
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
  $('stand').textContent = state && state.zeit ? 'Stand ' + new Date(state.zeit).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'Noch keine Daten';

  // Kennzahlen unter dem Ring
  const setK = (id, text, v, sub) => { $(id).textContent = c.rows.length ? text : '—'; $(id).className = v == null ? 'gold' : pc(v); if (sub != null) $(id + '2').textContent = c.rows.length ? sub : ''; };
  setK('h-day', sEur0(c.tag), c.tag, sPct(c.tagPct));
  setK('h-gain', sPct1(c.gewinnPct), c.gewinn, sEur0(c.gewinn));

  // Gewichtung
  const w = $('weights'); w.replaceChildren();
  const max = Math.max(1, ...c.rows.map((r) => r.anteil));
  c.rows.forEach((r) => {
    const row = el('div', 'wrow'); const bar = el('div', 'wbar'); const fill = el('i');
    fill.style.width = (r.anteil / max) * 100 + '%'; fill.style.background = KAT_COLOR[r.kategorie] || 'var(--c-aktie)';
    bar.append(fill); row.append(el('span', 'n', r.kurz || r.name), bar, el('span', 'p', pct1(r.anteil)));
    w.append(row);
  });

  if (c.rows[0]) $('s-gew').textContent = (c.rows[0].kurz || c.rows[0].name) + ' ' + pct1(c.rows[0].anteil);

  // KI-Abhängigkeit (live mit aktuellen Kursen)
  const ki = kiStats(c);
  $('ki-pct').textContent = c.rows.length ? pct1(ki.pct) : '—';
  $('ki-pct').style.color = ki.pct > 40 ? 'var(--red)' : ki.pct > 25 ? 'var(--amber)' : 'var(--green)';
  $('s-ki').textContent = $('ki-pct').textContent; $('s-ki').className = 'acc-s ' + (ki.pct > 40 ? 'neg' : ki.pct > 25 ? 'warn' : 'pos');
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
  if (c.rows.length) { const st = risikoStufe(c); $('s-risk').textContent = st.stufe + ' · ' + st.score; $('s-risk').className = 'acc-s ' + st.cls; }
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
  const PG = [['ETF', 'ETFs'], ['Aktie', 'Aktien'], ['Krypto', 'Krypto']];
  const inGruppe = (k) => c.rows.filter((r) => (k === 'Aktie' ? r.kategorie !== 'ETF' && r.kategorie !== 'Krypto' : r.kategorie === k));
  PG.forEach(([k, label]) => { const rs = inGruppe(k); if (!rs.length) return;
  const gw = rs.reduce((a, r) => a + r.wert, 0);
  const gh = el('div', 'pgroup'); gh.append(el('h2', null, label), el('span', 'muted', eur0(gw) + ' · ' + pct1(c.total ? (gw / c.total) * 100 : 0))); list.append(gh);
  rs.forEach((r) => {
    const it = el('button', 'item');
    const logo = el('div', 'logo', (r.kurz || r.name).replace(/^MSCI\s+/i, '').replace(/[^A-Za-zÄÖÜäöü0-9]/g, '').slice(0, 2));
    logo.style.color = r.kategorie === 'Aktie' ? '#d2ac70' : r.kategorie === 'Krypto' ? '#ee8f6a' : KAT_COLOR[r.kategorie];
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
  }); });

  // Vermögen & Kennzahlen
  renderVermoegen(c);
  renderCash();

  // Risiko-Tab
  renderRisk(c);

  renderAnalyse(c);
}

/* ================= Vermögen, Kennzahlen & IZF ================= */
// Bargeld (Konten außerhalb des Depots)
let cash = LS.get('dj_cash', null) || PRIV.cash.map((x) => ({ ...x }));
function kaufFlows(r) {
  const own = (extra[r.id] || {}).kauf;
  // Einträge [Datum, Betrag, geschätzt?]; negative Beträge sind Verkäufe. Ein eigenes Kaufdatum ersetzt nur geschätzte Daten.
  if (PRIV.kaeufe[r.id]) return PRIV.kaeufe[r.id].map(([d, v, g]) => ({ d: g && own ? own : d, v: -v, exakt: !g || !!own }));
  const d = own || PRIV.kaufSchaetz[r.id] || '2025-06-01';
  return [{ d, v: -(Number(r.stueck) * Number(r.einstand)), exakt: !!own }];
}
// Interner Zinsfuß (XIRR): Zahlungsströme mit Datum, Lösung per Bisektion
function xirr(flows) {
  const t0 = new Date(flows[0].d).getTime();
  const f = (r) => flows.reduce((a, x) => a + x.v / Math.pow(1 + r, (new Date(x.d).getTime() - t0) / 31557600000), 0);
  let lo = -0.99, hi = 10;
  if (f(lo) * f(hi) > 0) return null;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (f(lo) * f(mid) <= 0) hi = mid; else lo = mid; }
  return (lo + hi) / 2;
}
function kennzahlen(c, jahr) {
  const inJahr = (d) => !jahr || String(d).slice(0, 4) === String(jahr);
  const bar = dv.eintraege.filter((e) => e.art === 'bar' && inJahr(e.datum));
  const divNetto = bar.reduce((a, e) => a + Number(e.betrag), 0);
  const divBrutto = bar.reduce((a, e) => a + Number(e.brutto || Number(e.betrag) / 0.85), 0);
  const real = PRIV.realisiert.filter((x) => inJahr(x.d)).reduce((a, x) => a + x.eur, 0);
  const zinsen = PRIV.zinsen.filter((x) => inJahr(x[0])).reduce((a, x) => a + x[1], 0);
  const steuern = (divBrutto - divNetto) + (!jahr || jahr === 2024 ? PRIV.kestBezahlt : 0) + (!jahr ? PRIV.gebuehren : 0);
  const investiert = c.total - c.gewinn;
  const out = { investiert, kurs: c.gewinn, kursPct: c.gewinnPct, real, divNetto, divBrutto, zinsen, steuern };
  out.gesamt = (jahr ? 0 : c.gewinn) + real + divNetto + zinsen - (jahr ? 0 : PRIV.kestBezahlt) /* Gebühren stecken schon in Einstand und realisierten Ergebnissen */;
  // IZF über alles: Käufe raus, Dividenden/Zinsen/realisierte Ergebnisse rein, heutiger Depotwert rein
  const flows = [];
  let geschaetzt = 0;
  c.rows.forEach((r) => { kaufFlows(r).forEach((x) => { flows.push(x); if (!x.exakt) geschaetzt++; }); });
  dv.eintraege.filter((e) => e.art === 'bar').forEach((e) => flows.push({ d: e.datum, v: Number(e.betrag) }));
  PRIV.realisiert.filter((x) => !x.cf).forEach((x) => flows.push({ d: x.d, v: x.eur })); // cf: Käufe/Verkäufe sind schon einzeln enthalten
  PRIV.geschlossen.forEach(([d, v]) => flows.push({ d, v: -v }));
  PRIV.zinsen.forEach((x) => flows.push({ d: x[0], v: x[1] }));
  flows.push({ d: today(), v: c.total });
  flows.sort((a, b) => (a.d < b.d ? -1 : 1));
  out.izf = c.rows.length ? xirr(flows) : null;
  out.izfGeschaetzt = geschaetzt;
  return out;
}

let kzJahr = LS.get('dj_kz_jahr', '');
// Zahl weich hochzählen (nur bei Änderung; ohne Bewegung, wenn das Gerät das so will)
let zStand = null, zRaf = 0;
function zaehle(elem, ziel) {
  cancelAnimationFrame(zRaf);
  elem.textContent = ziel == null ? '—' : eur0(ziel);
  const von = zStand == null ? 0 : zStand; zStand = ziel;
  if (ziel == null || Math.abs(ziel - von) < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const t0 = performance.now(), dauer = 700;
  const schritt = (t) => { const p = Math.min(1, Math.max(0, (t - t0) / dauer)); elem.textContent = eur0(von + (ziel - von) * (1 - Math.pow(1 - p, 3))); if (p < 1) zRaf = requestAnimationFrame(schritt); };
  zRaf = requestAnimationFrame(schritt);
}
let ringIntro = true;
let ringSel = null; // angetippter Bereich im Ring
function renderVermoegen(c) {
  const cashSum = cash.reduce((a, x) => a + Number(x.betrag || 0), 0);
  const groups = [
    { k: 'ETF', label: 'ETFs', n: c.rows.filter((r) => r.kategorie === 'ETF').length, wert: c.rows.filter((r) => r.kategorie === 'ETF').reduce((a, r) => a + r.wert, 0), col: 'var(--c-etf)' },
    { k: 'Aktie', label: 'Aktien', n: c.rows.filter((r) => r.kategorie === 'Aktie').length, wert: c.rows.filter((r) => r.kategorie === 'Aktie').reduce((a, r) => a + r.wert, 0), col: 'var(--c-aktie)' },
    { k: 'Krypto', label: 'Krypto', n: c.rows.filter((r) => r.kategorie === 'Krypto').length, wert: c.rows.filter((r) => r.kategorie === 'Krypto').reduce((a, r) => a + r.wert, 0), col: 'var(--c-krypto)' },
    { k: 'Cash', label: 'Cash', n: cash.length, wert: cashSum, col: 'var(--c-cash)' }
  ].filter((g) => g.wert > 0);
  const total = groups.reduce((a, g) => a + g.wert, 0);
  if (ringSel && !groups.some((g) => g.k === ringSel)) ringSel = null;
  const sel = groups.find((g) => g.k === ringSel);
  $('v-name').textContent = sel ? sel.label : 'Gesamt';
  zaehle($('v-total'), c.rows.length ? (sel ? sel.wert : total) : null);
  $('v-sub').textContent = !c.rows.length ? '' : sel ? pct1(total ? (sel.wert / total) * 100 : 0) + ' vom Vermögen' : 'Depot ' + eur0(c.total);
  const pick = (k) => { ringSel = ringSel === k ? null : k; renderVermoegen(c); };
  const svg = $('v-donut'); svg.replaceChildren();
  const NS = 'http://www.w3.org/2000/svg'; const R = 54, C = 2 * Math.PI * R; let off = 0;
  groups.forEach((g) => {
    const len = total ? (g.wert / total) * C : 0;
    const kreis = (attrs, cls) => { const x = document.createElementNS(NS, 'circle'); Object.entries({ cx: 60, cy: 60, r: R, fill: 'none', transform: 'rotate(-90 60 60)', 'stroke-dasharray': `${Math.max(0.5, len - 2)} ${C}`, 'stroke-dashoffset': -(off + 1), ...attrs }).forEach(([k, v]) => x.setAttribute(k, v)); x.classList.add(cls); svg.append(x); return x; };
    const vis = kreis({ stroke: g.col, 'stroke-width': sel === g ? 8 : 5.4 }, 'seg-vis');
    if (sel && sel !== g) vis.style.opacity = 0.3;
    // breitere unsichtbare Fläche, damit der schmale Ring gut zu treffen ist
    kreis({ stroke: 'transparent', 'stroke-width': 20 }, 'seg-ring').addEventListener('click', (e) => { e.stopPropagation(); pick(g.k); });
    off += len;
  });
  if (ringIntro && c.rows.length) { ringIntro = false; svg.classList.add('intro'); setTimeout(() => svg.classList.remove('intro'), 1100); }
  svg.onclick = () => { if (ringSel) { ringSel = null; renderVermoegen(c); } };
  const lg = $('v-legend'); lg.replaceChildren();
  groups.forEach((g) => {
    const li = el('li', 'vrow'); const sw = el('span', 'sw'); sw.style.background = g.col;
    const lab = el('span', 'vlab'); lab.append(sw, el('span', null, g.label));
    li.append(lab, el('span', 'vpct', pct1(total ? (g.wert / total) * 100 : 0)), el('span', 'val', eur0(g.wert)));
    li.classList.add('click'); if (sel === g) li.classList.add('sel');
    li.setAttribute('role', 'button'); li.tabIndex = 0; li.setAttribute('aria-expanded', String(sel === g));
    li.addEventListener('click', () => pick(g.k));
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(g.k); } });
    lg.append(li);
    if (sel !== g) return;
    const items = g.k === 'Cash' ? cash.map((x) => ({ n: x.name, w: Number(x.betrag), go: () => show('settings') }))
      : c.rows.filter((r) => r.kategorie === g.k).map((r) => ({ n: r.kurz || r.name, w: r.wert, go: () => openSheet(r.id) }));
    items.sort((a, b) => b.w - a.w).forEach((x) => {
      const d = el('li', 'vrow vsub click');
      const b = el('button', 'vbtn'); b.type = 'button';
      b.append(el('span', null, x.n), el('span', 'val', eur0(x.w)));
      b.addEventListener('click', x.go); d.append(b); lg.append(d);
    });
  });

  // Kennzahlen
  const k = kennzahlen(c, kzJahr ? Number(kzJahr) : null);
  const box = $('kz-list'); box.replaceChildren();
  const row = (label, right, sub) => { const li = el('li', 'kzrow'); li.append(el('span', null, label)); const r = el('span', 'kzr'); if (sub) r.append(sub); r.append(right); li.append(r); box.append(li); };
  const pill = (t, v) => el('span', 'pill ' + (v > 0 ? 'pos' : v < 0 ? 'neg' : ''), t);
  const val = (t, v) => el('span', 'val ' + (v > 0 ? 'pos' : v < 0 ? 'neg' : ''), t);
  if (!kzJahr) {
    row('Investiertes Kapital', el('span', 'val', eur(k.investiert)));
    row('Kursgewinn', val(sEur(k.kurs), k.kurs), pill(sPct(k.kursPct), k.kurs));
  }
  row('Realisierte Gewinne', val(sEur(k.real), k.real));
  row('Dividenden', val(sEur(k.divBrutto), k.divBrutto), el('span', 'muted small', 'Netto ' + sEur(k.divNetto)));
  row('Zinsen', val(sEur(k.zinsen), k.zinsen));
  row('Steuern & Gebühren', val(k.steuern ? '−' + eur(k.steuern) : eur(0), -k.steuern));
  row('Gesamtertrag', val(sEur(k.gesamt), k.gesamt));
  $('kz-izf').textContent = k.izf == null ? '—' : sPct(k.izf * 100) + ' p. a.';
  $('kz-izf').className = 'big2 ' + (k.izf > 0 ? 'pos' : k.izf < 0 ? 'neg' : '');
  $('h-izf').textContent = k.izf == null ? '—' : sPct1(k.izf * 100).replace('+', '');
  $('s-kz').textContent = sEur0(k.gesamt); $('s-kz').className = 'acc-s ' + pc(k.gesamt);
  $('kz-izf-note').textContent = k.izfGeschaetzt ? `Der IZF ist deine echte Jahresrendite auf das eingezahlte Geld (mit Zeitpunkt jeder Einzahlung). ${k.izfGeschaetzt} Kaufdaten sind noch geschätzt – in der Position unter „Kaufdatum“ korrigieren.` : 'Der IZF ist deine echte Jahresrendite auf das eingezahlte Geld, mit dem Zeitpunkt jeder Einzahlung.';

  // Holdings Top / Flop (heute)
  const sorted = c.rows.filter((r) => r.kurs).slice().sort((a, b) => b.tagPct - a.tagPct);
  const mk = (r) => { const b = el('button', 'mini hold'); b.style.width = '100%'; const l = el('span', 'hl'); l.append(el('span', null, r.kurz || r.name), el('span', 'muted small', sEur(r.tag))); const rr = el('span', 'hr'); rr.append(el('span', 'val ' + pc(r.tagPct), sPct(r.tagPct))); b.append(l, rr); b.addEventListener('click', () => openSheet(r.id)); return b; };
  const top = $('h-top'), flop = $('h-flop'); top.replaceChildren(); flop.replaceChildren();
  sorted.filter((r) => r.tagPct > 0).slice(0, 2).forEach((r) => top.append(mk(r)));
  sorted.filter((r) => r.tagPct < 0).reverse().slice(0, 2).forEach((r) => flop.append(mk(r)));
  if (!top.children.length) top.append(el('p', 'empty', 'Heute keine Gewinner.'));
  if (!flop.children.length) flop.append(el('p', 'empty', 'Heute keine Verlierer.'));
}
$('kz-jahr').addEventListener('change', () => { kzJahr = $('kz-jahr').value; LS.set('dj_kz_jahr', kzJahr); render(); });

function renderCash() {
  const l = $('cash-list'); if (!l) return; l.replaceChildren();
  cash.forEach((x) => {
    const b = el('button', 'mini'); b.style.width = '100%';
    b.append(el('span', null, x.name), el('span', 'val', eur(Number(x.betrag))));
    b.addEventListener('click', () => {
      if (b.dataset.c !== '1') { b.dataset.c = '1'; b.firstChild.textContent = 'Nochmal tippen zum Löschen'; setTimeout(() => render(), 2500); return; }
      cash = cash.filter((y) => y !== x); LS.set('dj_cash', cash); render();
    });
    l.append(b);
  });
  if (!cash.length) l.append(el('p', 'empty', 'Kein Bargeld eingetragen.'));
}
$('cash-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('c-name').value.trim(); const betrag = Number($('c-betrag').value);
  if (!name || !isFinite(betrag)) return;
  const ex = cash.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (ex) ex.betrag = betrag; else cash.push({ id: 'c' + Date.now(), name, betrag });
  LS.set('dj_cash', cash); $('c-name').value = ''; $('c-betrag').value = ''; render(); toast('Gespeichert');
});

/* ================= Analyse ================= */
function kv(label, value, cls) { const li = el('li'); li.append(el('span', null, label), el('span', 'val ' + (cls || ''), value)); return li; }
const pc = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');

// Kurs des MSCI-World-ETF an einem Tag: 1. exakt aus der privaten Tabelle, 2. Tageskurse (1 Jahr), 3. Wochenkurse (5 Jahre, dazwischen interpoliert)
function weltKurs(d) {
  if (PRIV.weltkurse[d]) return PRIV.weltkurse[d];
  const tag = remote['1y'] && remote['1y'].punkte;
  if (tag && tag.length && tag[0].d <= d) { const p = tag.find((x) => x.d >= d) || tag[tag.length - 1]; return p.world; }
  const wo = remote['5y'] && remote['5y'].punkte;
  if (!wo || wo.length < 2) return null;
  const t = new Date(d).getTime(), ende = (x) => new Date(x.d).getTime() + 4 * 864e5; // Wochenkurs = Schluss am Freitag
  const n = wo.findIndex((x) => ende(x) >= t);
  if (n < 0) return wo[wo.length - 1].world;
  if (n === 0) return ende(wo[0]) - t <= 7 * 864e5 ? wo[0].world : null;
  const a = wo[n - 1], b = wo[n];
  return a.world + (b.world - a.world) * ((t - ende(a)) / (ende(b) - ende(a)));
}
// Gleiche Beträge am gleichen Tag in den MSCI World: Was wäre das heute wert?
function weltVergleich(c) {
  const world = c.rows.find((r) => r.id === 'world');
  if (!world || !world.kurs) return null;
  const bar = dv.eintraege.filter((e) => e.art === 'bar').map((e) => ({ pos: e.pos, d: e.datum, v: Number(e.betrag) }));
  const ids = new Set(c.rows.map((r) => r.id));
  const teile = c.rows.map((r) => ({ id: r.id, name: r.kurz || r.name, wert: r.wert, flows: [...kaufFlows(r), ...bar.filter((x) => x.pos === r.id)] }));
  const rest = [...bar.filter((x) => !ids.has(x.pos)), ...PRIV.realisiert.filter((x) => !x.cf).map((x) => ({ d: x.d, v: x.eur })),
    ...PRIV.geschlossen.map(([d, v]) => ({ d, v: -v })), ...PRIV.zinsen.map((x) => ({ d: x[0], v: x[1] }))];
  if (rest.length) teile.push({ id: '_zu', name: 'Verkauftes', wert: 0, flows: rest });
  let fehlt = false;
  teile.forEach((t) => {
    if (t.id === 'world') { t.welt = t.wert; t.diff = 0; return; }
    t.welt = t.flows.reduce((a, x) => { const k = weltKurs(x.d); if (!k) { fehlt = true; return a; } return a - (x.v / k) * world.kurs; }, 0);
    t.diff = t.wert - t.welt;
  });
  if (fehlt) return { fehlt };
  const welt = teile.reduce((a, t) => a + t.welt, 0);
  const alle = teile.flatMap((t) => t.flows).sort((a, b) => (a.d < b.d ? -1 : 1));
  if (!alle.length) return null;
  return { teile, depot: c.total, welt, diff: c.total - welt, izf: xirr([...alle, { d: today(), v: c.total }]), izfWelt: xirr([...alle, { d: today(), v: welt }]) };
}
function renderVergleich(c) {
  const v = weltVergleich(c), l = $('bm-list'), p = $('bm-pos'); l.replaceChildren(); p.replaceChildren();
  $('bm-fazit').textContent = '';
  if (!v || v.fehlt) {
    $('bm-diff').textContent = '—'; $('bm-diff').className = 'mid';
    ['1y', '5y'].forEach((r) => { if (!remote[r] && !remoteFail[r]) loadVerlauf(r); });
    $('bm-lab').textContent = v ? (remoteFail['5y'] && remoteFail['5y'] !== 'lädt' ? 'Kursverlauf konnte nicht geladen werden.' : 'Lade Kursverlauf …') : 'Dafür braucht es den MSCI World in deinen Positionen.';
    return;
  }
  $('bm-diff').textContent = sEur0(v.diff); $('bm-diff').className = 'mid ' + pc(v.diff);
  $('bm-lab').textContent = v.diff >= 0 ? 'mehr als mit dem MSCI World' : 'weniger als mit dem MSCI World';
  const proJahr = (x) => (x == null ? '—' : sPct1(x * 100));
  l.append(kv('Dein Depot heute', eur0(v.depot)), kv('Alles im MSCI World', eur0(v.welt)), kv('Deine Rendite pro Jahr', proJahr(v.izf), pc(v.izf)), kv('MSCI World pro Jahr', proJahr(v.izfWelt), pc(v.izfWelt)));
  const s = v.teile.filter((t) => t.id !== 'world').sort((a, b) => b.diff - a.diff);
  const max = Math.max(1, ...s.map((t) => Math.abs(t.diff)));
  s.forEach((t) => {
    const w = el('div', 'wrow'); const b = el('div', 'wbar'); const f = el('i');
    f.style.width = (Math.abs(t.diff) / max) * 100 + '%'; f.style.background = t.diff >= 0 ? 'var(--green)' : 'var(--red)'; b.append(f);
    w.append(el('span', 'n', t.name), b, el('span', 'p ' + pc(t.diff), sEur0(t.diff))); p.append(w);
  });
  const top = s[0], flop = s[s.length - 1];
  if (top && flop && top !== flop) $('bm-fazit').textContent = [top.diff > 0 ? `Am meisten gebracht: ${top.name} (${sEur0(top.diff)}).` : '', flop.diff < 0 ? `Am meisten gekostet: ${flop.name} (${sEur0(flop.diff)}).` : ''].join(' ').trim();
}

function renderAnalyse(c) {
  if (!c.rows.length) return;
  renderVergleich(c);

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
  if (lr[0]) $('s-land').textContent = lr[0].l + ' ' + pct1(lr[0].a);
  // Kontinente
  const kont = {};
  lr.forEach((x) => { const k = x.l.startsWith('Ohne Land') ? 'Ohne Kontinent (Krypto)' : KONTINENT[x.l] || 'Unbekannt'; kont[k] = (kont[k] || 0) + x.a; });
  const KC = { Nordamerika: '#e3c68c', Europa: '#93a3b5', Asien: '#a8834a', 'Südamerika': '#b99ad6', Afrika: '#d98fa0', Ozeanien: '#6fb3a8', 'Ohne Kontinent (Krypto)': '#c9653f', Unbekannt: '#6d6857' };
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
  $('plan-head').textContent = `${eur0(plan.rate)} so aufteilen:`;

  // --- Steuer ---
  renderTax(c);

  // --- Dividenden ---
  renderDiv(c);
  renderDivTax();
}

const RANGES = { '1M': 31, '3M': 91, '1J': 365, Start: 0 };
let range = LS.get('dj_range', 'Start');
if (!(range in RANGES)) range = 'Start';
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
document.querySelectorAll('#ranges button').forEach((b) => b.addEventListener('click', () => { range = b.dataset.r; LS.set('dj_range', range); drawChart(); }));

// Alle echten Zahlungen: Käufe negativ, Verkäufe/Dividenden/Zinsen positiv
function alleZahlungen(c) {
  return [...c.rows.flatMap((r) => kaufFlows(r)), ...dv.eintraege.filter((e) => e.art === 'bar').map((e) => ({ d: e.datum, v: Number(e.betrag) })),
    ...PRIV.realisiert.filter((x) => !x.cf).map((x) => ({ d: x.d, v: x.eur })), ...PRIV.geschlossen.map(([d, v]) => ({ d, v: -v })), ...PRIV.zinsen.map((x) => ({ d: x[0], v: x[1] }))]
    .filter((x) => x.d <= today()).sort((a, b) => (a.d < b.d ? -1 : 1));
}
// Echter Depotwert je Tag: gespeicherter Verlauf mit den damaligen Stückzahlen, danach Backend-Kurse abzüglich späterer Käufe
function echterVerlauf(c) {
  const alt = PRIV.depotverlauf || [];
  if (!alt.length) return [];
  const pts = alt.map(([d, w, world]) => ({ d, w, world }));
  const letzter = pts[pts.length - 1].d, world = c.rows.find((r) => r.id === 'world');
  const kaeufe = c.rows.flatMap((r) => kaufFlows(r));
  ((remote['1y'] && remote['1y'].punkte) || []).filter((x) => x.d > letzter && x.d < today() && x.world).forEach((x) => pts.push({ d: x.d, w: x.w + kaeufe.filter((f) => f.d > x.d).reduce((a, f) => a + f.v, 0), world: x.world }));
  if (world && world.kurs && c.total) { while (pts.length && pts[pts.length - 1].d >= today()) pts.pop(); pts.push({ d: today(), w: c.total, world: world.kurs }); }
  return pts;
}
// Gewinn in Euro ab Beginn des Zeitraums: dein Depot und dasselbe Geld im MSCI World
function gewinnVerlauf(c, tage) {
  const alle = echterVerlauf(c);
  if (alle.length < 2) return null;
  const von = tage ? new Date(Date.now() - tage * 864e5).toISOString().slice(0, 10) : '';
  let s = alle.findIndex((p) => p.d >= von); if (tage && s > 0 && alle[s].d > von) s--;
  const pts = alle.slice(Math.max(0, s)), p0 = pts[0], ganz = !tage;
  const fl = alleZahlungen(c).filter((x) => ganz || x.d > p0.d).map((x) => ({ ...x, k: weltKurs(x.d) }));
  if (fl.some((x) => !x.k)) return null;
  const w0 = ganz ? 0 : p0.w, u0 = ganz ? 0 : p0.w / p0.world;
  let n = 0, ein = 0, u = u0;
  const out = pts.map((p) => { while (n < fl.length && fl[n].d <= p.d) { ein -= fl[n].v; u -= fl[n].v / fl[n].k; n++; } return { d: p.d, t: new Date(p.d).getTime(), w: p.w, ein, g: p.w - w0 - ein, gw: u * p.world - w0 - ein }; });
  const t0 = out[0].t, T = Math.max(1, out[out.length - 1].t - t0);
  const kapital = w0 - fl.reduce((a, x) => a + x.v * Math.max(0, 1 - (new Date(x.d).getTime() - t0) / T), 0);
  return { pts: out, kapital, w0 };
}
let chartTouch = {};
['touchstart', 'touchmove', 'touchend', 'touchcancel', 'mousemove', 'mouseleave'].forEach((n) => $('chart').addEventListener(n, (e) => { if (chartTouch[n]) chartTouch[n](e); }, { passive: false }));
$('chart').addEventListener('contextmenu', (e) => e.preventDefault());
function drawChart() {
  const c = compute(state); if (!c.rows.length) return;
  const svg = $('chart'), chg = $('chart-chg'), info = $('chart-info'); svg.replaceChildren(); chartTouch = {}; $('chart-tag').textContent = '';
  document.querySelectorAll('#ranges button').forEach((b) => b.classList.toggle('active', b.dataset.r === range));
  const letzter = (PRIV.depotverlauf || []).slice(-1)[0];
  if (letzter && Date.now() - new Date(letzter[0]).getTime() > 3 * 864e5 && !remote['1y'] && !remoteFail['1y']) loadVerlauf('1y');
  const v = gewinnVerlauf(c, RANGES[range]);
  if (!v) { chg.replaceChildren(); $('chart-von').textContent = $('chart-bis').textContent = ''; info.textContent = PRIV.depotverlauf && PRIV.depotverlauf.length ? 'Lade Kursverlauf …' : 'Noch kein Verlauf geladen. Zieh nach unten zum Aktualisieren.'; if (!remote['5y'] && !remoteFail['5y']) loadVerlauf('5y'); return; }
  const p = v.pts, z = p[p.length - 1], ganz = range === 'Start';
  const vv = ganz ? weltVergleich(c) : null;
  if (vv && !vv.fehlt) z.gw = z.g - vv.diff; // gleiche Zahl wie im Tab Analyse
  const NS = 'http://www.w3.org/2000/svg', W = 320, H = 150, P = 6;
  const all = [0, ...p.map((x) => x.g), ...p.map((x) => x.gw)];
  let min = Math.min(...all), max = Math.max(...all); const pad = Math.max(10, (max - min) * 0.08); min -= pad; max += pad;
  const x = (t) => P + ((t - p[0].t) / Math.max(1, z.t - p[0].t)) * (W - 2 * P), y = (g) => H - P - ((g - min) / (max - min)) * (H - 2 * P);
  const mk = (n, at) => { const e = document.createElementNS(NS, n); Object.entries(at).forEach(([k, q]) => e.setAttribute(k, q)); svg.append(e); return e; };
  const pfad = (key) => p.map((q, i) => (i ? 'L' : 'M') + x(q.t).toFixed(1) + ' ' + y(q[key]).toFixed(1)).join('');
  mk('path', { d: `M${P} ${y(0).toFixed(1)}H${W - P}`, stroke: '#4a463a', 'stroke-width': 1, 'stroke-dasharray': '2 4' });
  mk('path', { d: pfad('gw'), fill: 'none', stroke: 'var(--c-world)', 'stroke-width': 1.6, 'stroke-linejoin': 'round' });
  mk('path', { d: pfad('g'), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2.2, 'stroke-linejoin': 'round' });
  const strich = mk('path', { d: '', stroke: 'var(--fg)', 'stroke-width': 0.8, opacity: 0.6 }), k1 = mk('circle', { r: 3.5, fill: 'var(--c-world)' }), k2 = mk('circle', { r: 3.5, fill: 'var(--accent)' });
  const zeile = (col, t, g, sub) => { const q = el('div', 'chl'), sw = el('span', 'sw'); sw.style.background = col; q.append(sw, el('span', null, t), el('span', 'val ' + pc(g), sEur0(g) + sub)); return q; };
  const zeige = (q, fertig) => {
    k1.setAttribute('cx', x(q.t)); k1.setAttribute('cy', y(q.gw)); k2.setAttribute('cx', x(q.t)); k2.setAttribute('cy', y(q.g)); strich.setAttribute('d', fertig ? '' : `M${x(q.t)} ${P}V${H - P}`);
    const pz = (g, izf) => (!fertig ? '' : ganz ? (vv && izf != null ? ` · ${sPct1(izf * 100).replace('+', '')} p. a.` : '') : v.kapital > 0 ? ' · ' + sPct1((g / v.kapital) * 100) : '');
    chg.replaceChildren(zeile('var(--accent)', 'Dein Depot', q.g, pz(q.g, vv && vv.izf)), zeile('var(--c-world)', 'MSCI World', q.gw, pz(q.gw, vv && vv.izfWelt)));
    const df = q.g - q.gw, ein = q.ein;
    $('chart-tag').textContent = fertig ? '' : dDate(q.d);
    info.textContent = fertig ? `Mit gleichem Geld im MSCI World hättest du ${eur0(Math.abs(df))} ${df >= 0 ? 'weniger' : 'mehr'}. ` + (ganz ? `Netto eingezahlt: ${eur0(ein)}.` : `Depotwert ${eur0(v.w0)} → ${eur0(q.w)}, neu eingezahlt ${eur0(ein)}.`)
      : `Depotwert ${eur0(q.w)}, netto eingezahlt ${eur0(ein + v.w0)}. ${eur0(Math.abs(df))} ${df >= 0 ? 'vor' : 'hinter'} dem World.`;
  };
  zeige(z, true); $('chart-von').textContent = dDate(p[0].d); $('chart-bis').textContent = 'heute';
  // Kurve entlangfahren: Finger halten und ziehen (oder Maus darüber)
  const an = (cx) => { const b = svg.getBoundingClientRect(), t = p[0].t + (((cx - b.left) / b.width * W - P) / (W - 2 * P)) * (z.t - p[0].t); let n = p[0]; p.forEach((q) => { if (Math.abs(q.t - t) < Math.abs(n.t - t)) n = q; }); zeige(n, false); };
  let aktiv = false, x0 = 0, y0 = 0, halte = 0;
  const aus = () => { clearTimeout(halte); aktiv = false; zeige(z, true); };
  chartTouch.touchstart = (e) => { if (e.touches.length > 1) { aus(); return; } const f = e.touches[0]; x0 = f.clientX; y0 = f.clientY; clearTimeout(halte); halte = setTimeout(() => { aktiv = true; an(x0); }, 130); };
  chartTouch.touchmove = (e) => {
    const f = e.touches[0], dx = Math.abs(f.clientX - x0), dy = Math.abs(f.clientY - y0);
    if (!aktiv) { if (dy > 8 && dy > dx) { clearTimeout(halte); return; } if (dx > 6) { clearTimeout(halte); aktiv = true; } }
    if (aktiv) { if (e.cancelable) e.preventDefault(); e.stopPropagation(); an(f.clientX); }
  };
  chartTouch.touchend = chartTouch.touchcancel = chartTouch.mouseleave = aus;
  chartTouch.mousemove = (e) => an(e.clientX);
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
    b.append(el('span', null, `${dDate(e.datum)} · ${/\(Dividende/.test(e.name) ? e.name.replace(/ \(Dividende(, )?([^)]*)\)/, (m, k, q) => (q ? ' · ' + q : '')) : e.name + ' (' + e.art + ')'}`), el('span', 'badge ' + pc(Number(e.gewinn)), sEur(Number(e.gewinn))));
    b.addEventListener('click', () => {
      if (b.dataset.c !== '1') { b.dataset.c = '1'; b.firstChild.textContent = 'Nochmal tippen zum Löschen'; setTimeout(() => render(), 2500); return; }
      tax.eintraege = tax.eintraege.filter((x) => x !== e); LS.set('dj_tax', tax); render();
    });
    el2.append(b);
  });
  if (!es.length) el2.append(el('p', 'empty', 'Noch keine Verkäufe oder Dividenden eingetragen.'));
}

/* ================= Dividenden ================= */
// Geschätzte Dividendenrendite (% p.a.) und Art (bar = ausschüttend, reinvest = thesaurierend), je Position änderbar
let dv = LS.get('dj_div', { eintraege: [], cfg: {} });
const divCfg = (r) => {
  const own = dv.cfg[r.id] || {};
  const def = PRIV.divDefault[(r.isin || '').toUpperCase()] || { y: 0, art: r.kategorie === 'ETF' ? 'reinvest' : 'bar' };
  return { y: own.y != null && own.y !== '' ? Number(own.y) : r.kategorie === 'Krypto' ? 0 : def.y, art: own.art || def.art };
};
const eur2 = (v) => fEur2.format(v);
// Dividenden aus den privaten Daten übernehmen. betrag = netto, brutto = vor Quellensteuer.
function seedDiv() {
  dv.geloescht = dv.geloescht || [];
  let changed = false;
  PRIV.dividenden.forEach((x) => {
    if (dv.geloescht.includes(x.id) || dv.eintraege.some((e) => e.id === x.id)) return;
    dv.eintraege.push({ ...x }); changed = true;
    if (!x.noTax && !tax.eintraege.some((t) => t.ref === x.id)) tax.eintraege.push({ datum: x.datum, name: `${x.name} (Dividende, ${x.quelle})`, art: 'Dividende', gewinn: x.brutto, ref: x.id });
  });
  if (changed) { LS.set('dj_div', dv); LS.set('dj_tax', tax); }
}
seedDiv();
// Private Daten vom Backend holen (nur mit gültigem Zugangscode) und auf dem Gerät merken
async function ladePrivat() {
  let data;
  try { data = await api({ action: 'privat' }); } catch (e) { return; }
  if (!data || data.error || !data.privat) return;
  if (JSON.stringify(data.privat) === JSON.stringify(LS.get('dj_privat', null))) return;
  LS.set('dj_privat', data.privat); PRIV = { ...PRIV_LEER, ...data.privat };
  if (!LS.get('dj_cash', null)) cash = PRIV.cash.map((x) => ({ ...x }));
  PRIV.hist.forEach((h) => { if (!hist.some((x) => x.d === h.d)) hist.push(h); });
  hist.sort((a, b) => (a.d < b.d ? -1 : 1)); LS.set('dj_hist', hist);
  seedDiv(); render();
}

function renderDiv(c) {
  if (!c.rows.length) return;
  const jahr = String(new Date().getFullYear());
  const rows = c.rows.map((r) => { const k = divCfg(r); return { r, ...k, proJahr: (r.wert * k.y) / 100 }; });
  ['reinvest', 'bar'].forEach((art) => {
    const pre = art === 'reinvest' ? 'dr' : 'db';
    const mine = rows.filter((x) => x.art === art);
    const est = mine.reduce((a, x) => a + x.proJahr, 0);
    const es = dv.eintraege.filter((e) => e.art === art);
    const sumJahr = es.filter((e) => String(e.datum).slice(0, 4) === jahr).reduce((a, e) => a + Number(e.betrag), 0);
    const sumAll = es.reduce((a, e) => a + Number(e.betrag), 0);
    $(pre + '-est').textContent = eur2(sumJahr);
    $(pre + '-lab').textContent = jahr + (art === 'bar' ? ' erhalten, nach Quellensteuer' : ' reinvestiert, geschätzt');
    $(pre + '-n').textContent = String(es.length);
    const kl = $(pre + '-kv'); kl.replaceChildren();
    kl.append(kv('Insgesamt bisher', eur2(sumAll)), kv('Erwartet pro Jahr (Schätzung)', eur0(est)), kv('Im Schnitt pro Monat', eur2(est / 12)));
    // Übersicht pro Jahr (auch frühere Jahre)
    const jl = $(pre + '-years'); jl.replaceChildren();
    const byYear = {};
    es.forEach((e) => { const y = String(e.datum).slice(0, 4); byYear[y] = (byYear[y] || 0) + Number(e.betrag); });
    const ys = Object.keys(byYear).sort().reverse();
    const maxY = Math.max(1, ...Object.values(byYear));
    ys.forEach((y) => {
      const row = el('div', 'wrow'); const bar = el('div', 'wbar'); const fill = el('i');
      fill.style.width = (byYear[y] / maxY) * 100 + '%'; fill.style.background = art === 'bar' ? 'var(--green)' : 'var(--c-etf)';
      bar.append(fill); row.append(el('span', 'n', y), bar, el('span', 'p', eur0(byYear[y])));
      jl.append(row);
    });
    if (!ys.length) jl.append(el('p', 'empty', 'Noch keine Jahre eingetragen.'));
    // Quellen der geschätzten Dividende
    const src = $(pre + '-src'); src.replaceChildren();
    mine.filter((x) => x.proJahr > 0.005).sort((a, b) => b.proJahr - a.proJahr).forEach((x) => {
      const row = el('div', 'wrow'); const bar = el('div', 'wbar'); const fill = el('i');
      fill.style.width = (est ? (x.proJahr / est) * 100 : 0) + '%'; fill.style.background = art === 'bar' ? 'var(--green)' : 'var(--c-etf)';
      bar.append(fill); row.append(el('span', 'n', (x.r.kurz || x.r.name) + ' · ' + String(x.y).replace('.', ',') + ' %'), bar, el('span', 'p', eur0(x.proJahr)));
      src.append(row);
    });
    if (!src.children.length) src.append(el('p', 'empty', art === 'bar' ? 'Keine ausschüttenden Positionen mit Dividende.' : 'Keine thesaurierenden Positionen.'));
    // Liste der Einträge
    const list = $(pre + '-entries'); list.replaceChildren();
    es.slice().sort((a, b) => (a.datum < b.datum ? 1 : -1)).slice(0, 60).forEach((e) => {
      const p = c.rows.find((r) => r.id === e.pos);
      const b = el('button', 'mini'); b.style.width = '100%';
      const was = (p ? p.kurz || p.name : e.pos === '_alle' ? 'Mehrere Positionen' : e.name || '—') + (e.quelle === 'auto' ? ' · automatisch (geschätzt)' : e.quelle ? ' · ' + e.quelle : '');
      b.append(el('span', null, `${e.jahr ? 'Jahressumme ' + String(e.datum).slice(0, 4) : dDate(e.datum)} · ${was}`), el('span', 'badge pos', '+' + eur2(Number(e.betrag))));
      b.addEventListener('click', () => {
        if (b.dataset.c !== '1') { b.dataset.c = '1'; b.firstChild.textContent = 'Nochmal tippen zum Löschen'; setTimeout(() => render(), 2500); return; }
        dv.eintraege = dv.eintraege.filter((x) => x !== e); if (e.id) { dv.geloescht = [...(dv.geloescht || []), e.id]; tax.eintraege = tax.eintraege.filter((x) => x.ref !== e.id); LS.set('dj_tax', tax); } LS.set('dj_div', dv);
        if (e.taxRef) { tax.eintraege = tax.eintraege.filter((x) => x.ref !== e.taxRef); LS.set('dj_tax', tax); }
        render();
      });
      list.append(b);
    });
    if (!es.length) list.append(el('p', 'empty', art === 'bar' ? 'Noch keine Bar-Dividenden eingetragen.' : 'Noch keine Reinvestitionen eingetragen.'));
    // Auswahl der Positionen im Formular
    const sel = $(pre + '-pos');
    const keep = sel.value;
    const alle = document.createElement('option'); alle.value = '_alle'; alle.textContent = 'Mehrere / Gesamt';
    sel.replaceChildren(...c.rows.map((r) => { const o = document.createElement('option'); o.value = r.id; o.textContent = r.kurz || r.name; return o; }), alle);
    const first = mine.find((x) => x.proJahr > 0) || mine[0];
    sel.value = keep && (keep === '_alle' || c.rows.some((r) => r.id === keep)) ? keep : first ? first.r.id : c.rows[0].id;
  });
  // Einstellungen je Position
  const cfg = $('div-cfg'); cfg.replaceChildren();
  rows.filter((x) => x.r.kategorie !== 'Krypto').forEach((x) => {
    const tr = document.createElement('tr');
    const td1 = document.createElement('td'); td1.textContent = x.r.kurz || x.r.name;
    const td2 = document.createElement('td'); const inp = document.createElement('input'); inp.type = 'number'; inp.step = 'any'; inp.min = '0'; inp.inputMode = 'decimal'; inp.value = x.y; inp.setAttribute('aria-label', 'Dividendenrendite ' + (x.r.kurz || x.r.name));
    inp.addEventListener('change', () => { dv.cfg[x.r.id] = { ...(dv.cfg[x.r.id] || {}), y: inp.value }; LS.set('dj_div', dv); render(); });
    td2.append(inp);
    const td3 = document.createElement('td'); const s2 = document.createElement('select'); s2.setAttribute('aria-label', 'Art ' + (x.r.kurz || x.r.name));
    [['bar', 'bar'], ['reinvest', 'reinvest']].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; s2.append(o); });
    s2.value = x.art; s2.addEventListener('change', () => { dv.cfg[x.r.id] = { ...(dv.cfg[x.r.id] || {}), art: s2.value }; LS.set('dj_div', dv); render(); });
    td3.append(s2);
    const td4 = document.createElement('td'); td4.textContent = eur0(x.proJahr); td4.className = 'num';
    tr.append(td1, td2, td3, td4); cfg.append(tr);
  });
}

// Neue Dividenden automatisch eintragen: Backend liefert Ex-Tage und Beträge je Aktie (Yahoo).
// Eingetragen wird alles nach dem letzten echten Eintrag der Position (frühestens ab 24.12.2026), als Schätzung.
const AUTO_AB = '2026-12-24';
const QST = { USD: 0.15, DKK: 0.27, EUR: 0 };
async function autoDividenden(rows) {
  const last = LS.get('dj_div_auto_zeit', 0);
  if (Date.now() - last < 6 * 3600e3) return;
  let data;
  try { data = await api({ action: 'dividenden' }); } catch (e) { return; }
  if (!data || data.error || !data.aktien) return;
  LS.set('dj_div_auto_zeit', Date.now());
  dv.geloescht = dv.geloescht || [];
  let neu = 0;
  Object.keys(data.aktien).forEach((id) => {
    const r = rows.find((x) => x.id === id); if (!r || !(r.stueck > 0)) return;
    const a = data.aktien[id];
    const fx = a.waehrung === 'EUR' ? 1 : Number(data.fx[a.waehrung]);
    if (!fx) return;
    const echte = dv.eintraege.filter((e) => e.pos === id && e.art === 'bar' && e.quelle !== 'auto').map((e) => e.datum).sort();
    const ab = echte.length && echte[echte.length - 1] >= AUTO_AB ? echte[echte.length - 1] : AUTO_AB;
    a.divs.forEach(([datum, betrag]) => {
      if (datum <= ab) return;
      const eid = 'auto-' + id + '-' + datum;
      if (dv.geloescht.includes(eid) || dv.eintraege.some((e) => e.id === eid)) return;
      const brutto = Math.round(r.stueck * betrag * fx * 100) / 100;
      const q = QST[a.waehrung] != null ? QST[a.waehrung] : 0.15;
      const netto = Math.round(brutto * (1 - q) * 100) / 100;
      if (brutto <= 0) return;
      dv.eintraege.push({ id: eid, datum, pos: id, name: r.kurz || r.name, art: 'bar', betrag: netto, brutto, quelle: 'auto' });
      tax.eintraege.push({ datum, name: (r.kurz || r.name) + ' (Dividende, automatisch)', art: 'Dividende', gewinn: brutto, ref: eid });
      neu++;
    });
  });
  if (neu) { LS.set('dj_div', dv); LS.set('dj_tax', tax); render(); toast(neu === 1 ? 'Neue Dividende eingetragen' : neu + ' neue Dividenden eingetragen'); }
}

// Vorabpauschale der thesaurierenden ETFs (Beträge aus den privaten Daten).
// Die Vorabpauschale für Jahr X gilt am 2.1. von X+1 als zugeflossen und zählt zum Freibetrag von X+1.
function renderDivTax() {
  const box = $('div-tax'); if (!box) return;
  box.replaceChildren();
  const jahre = new Set(dv.eintraege.map((e) => Number(String(e.datum).slice(0, 4))));
  Object.values(PRIV.vorab).forEach((o) => Object.keys(o).forEach((y) => { jahre.add(Number(y)); jahre.add(Number(y) + 1); }));
  const tbl = document.createElement('table'); tbl.className = 'divt divtax';
  tbl.innerHTML = '<thead><tr><th>Jahr</th><th class="num">Brutto</th><th class="num">Quellenst.</th><th class="num">Vorab.*</th><th class="num">Dt. St.</th></tr></thead>';
  const tb = document.createElement('tbody');
  let sumQ = 0, sumSt = 0;
  [...jahre].sort().forEach((y) => {
    const bar = dv.eintraege.filter((e) => e.art === 'bar' && String(e.datum).slice(0, 4) === String(y));
    const brutto = bar.reduce((a, e) => a + Number(e.brutto || Number(e.betrag) / 0.85), 0);
    const netto = bar.reduce((a, e) => a + Number(e.betrag), 0);
    const quelle = Math.max(0, brutto - netto);
    // Vorabpauschale des Vorjahres zählt in diesem Jahr; 30 % Teilfreistellung
    const vp = Object.values(PRIV.vorab).reduce((a, o) => a + (o[y - 1] || 0), 0) * 0.7;
    const genutzt = brutto + vp;
    const ueber = Math.max(0, genutzt - tax.freibetrag);
    const steuer = ueber * PRIV.steuersatz;
    sumQ += quelle; sumSt += steuer;
    const tr = document.createElement('tr');
    [String(y), eur2(brutto), '−' + eur2(quelle), eur2(vp), eur2(steuer)].forEach((t, i) => { const td = document.createElement('td'); td.textContent = t; if (i) td.className = 'num'; tr.append(td); });
    tb.append(tr);
  });
  tbl.append(tb);
  const wrap = el('div', 'scroll'); wrap.append(tbl); box.append(wrap);
  const kl = el('ul', 'legend');
  kl.append(kv('Quellensteuer bisher (im Ausland einbehalten)', '−' + eur2(sumQ), 'neg'), kv('Deutsche Steuer bisher (über Freibetrag)', eur2(sumSt), sumSt ? 'neg' : 'pos'));
  const naechst = Object.values(PRIV.vorab).reduce((a, o) => a + (o[new Date().getFullYear()] || 0), 0);
  if (naechst) kl.append(kv('Vorabpauschale ' + new Date().getFullYear() + ' (im Januar fällig, davon 70 % steuerpflichtig)', eur2(naechst)));
  box.append(kl);
}

['reinvest', 'bar'].forEach((art) => {
  const pre = art === 'reinvest' ? 'dr' : 'db';
  $(pre + '-datum').value = today();
  $(pre + '-jahr').value = new Date().getFullYear() - 1;
  const modus = () => { const j = $(pre + '-modus').value === 'jahr'; $(pre + '-datum-l').hidden = j; $(pre + '-jahr-l').hidden = !j; if (j) $(pre + '-pos').value = '_alle'; };
  $(pre + '-modus').addEventListener('change', modus);
  $(pre + '-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const betrag = Number($(pre + '-betrag').value);
    if (!isFinite(betrag) || betrag <= 0) return;
    const jahrMode = $(pre + '-modus').value === 'jahr';
    let datum = $(pre + '-datum').value || today();
    if (jahrMode) { const y = Number($(pre + '-jahr').value); if (!(y > 1990 && y < 2100)) return; datum = y + '-12-31'; }
    const entry = { datum, pos: $(pre + '-pos').value, art, betrag };
    if (jahrMode) entry.jahr = true;
    // Dividenden zählen auch zum Steuer-Freibetrag (vereinfachte Rechnung)
    if ($(pre + '-tax').checked) {
      const ref = 'div' + Date.now();
      const opt = $(pre + '-pos').selectedOptions[0];
      tax.eintraege.push({ datum: entry.datum, name: (opt ? opt.textContent : 'Dividende') + ' (Dividende)', art: 'Dividende', gewinn: betrag, ref });
      entry.taxRef = ref; LS.set('dj_tax', tax);
    }
    dv.eintraege.push(entry); LS.set('dj_div', dv);
    $(pre + '-betrag').value = ''; render(); toast('Dividende eingetragen');
  });
});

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
  const card = el('div', 'risk'); 
  const head = el('div', 'risk-head');
  head.append(el('span', 'risk-name', 'Risiko'), el('span', 'badge ' + statusCls(r.status), r.status + ' · ' + r.score));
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
// Reserve-Werte, wenn für eine Position (noch) keine gemessenen Risikodaten da sind
const KRISE = (r) => (r.kategorie === 'Krypto' ? 1.5 : r.kategorie === 'ETF' ? 1 : r.risiko === 'hoch' ? 1.6 : r.risiko === 'mittel' ? 1.2 : 0.9);
const VOL_ERS = (r) => (r.kategorie === 'Krypto' ? 50 : r.kategorie === 'ETF' ? 15 : r.risiko === 'hoch' ? 55 : r.risiko === 'mittel' ? 35 : 24);
const linie = (x, pts) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = [pts[i - 1], pts[i]]; return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]); } return pts[pts.length - 1][1]; };
const minus = (t) => String(t).replace('-', '−');

// Risiko des Depots: heutige Gewichte × gemessene Schwankungen, Zusammenhänge und Krisen-Verluste
function risikoModell(c) {
  const D = PRIV.risikodaten || { ids: [], vol: [], korr: [], krise: [], krisen: [] };
  const ix = c.rows.map((r) => D.ids.indexOf(r.id));
  const w = c.rows.map((r) => (c.total ? r.wert / c.total : 0));
  const vol = c.rows.map((r, i) => (ix[i] >= 0 ? D.vol[ix[i]] : VOL_ERS(r)));
  const krise = c.rows.map((r, i) => (ix[i] >= 0 ? D.krise[ix[i]] : KRISE(r)));
  const korr = (a, b) => { if (a === b) return 1; const x = ix[a], y = ix[b]; if (x < 0 || y < 0) return 0.45; return x > y ? D.korr[x][y] : D.korr[y][x]; };
  const cw = w.map((_, a) => w.reduce((s, wb, b) => s + wb * vol[a] * vol[b] * korr(a, b), 0));
  const vari = w.reduce((s, wa, a) => s + wa * cw[a], 0);
  const wi = D.ids.indexOf('world');
  const welt = wi >= 0 ? D.vol[wi] : 15;
  return {
    D, vol: Math.sqrt(vari), welt, einzeln: w.reduce((s, wa, a) => s + wa * vol[a], 0),
    traeger: c.rows.map((r, a) => ({ r, w: w[a] * 100, risk: vari ? ((w[a] * cw[a]) / vari) * 100 : 0, vol: vol[a] })).sort((x, y) => y.risk - x.risk),
    crash: (fall) => c.rows.reduce((s, r, a) => s + r.wert * Math.min(0.95, fall * krise[a]), 0),
    krisen: (D.krisen || []).map((k) => ({ ...k, welt: wi >= 0 ? k.r[wi] : null, eur: c.rows.reduce((s, r, a) => s + r.wert * (ix[a] >= 0 ? k.r[ix[a]] / 100 : ((wi >= 0 ? k.r[wi] : -20) / 100) * krise[a]), 0) })),
    ohneDaten: c.rows.filter((_, i) => ix[i] < 0).map((r) => r.kurz || r.name)
  };
}
const verteilung = (c, fn) => { const m = {}; c.rows.forEach((r) => Object.entries(fn(r)).forEach(([k, p]) => { m[k] = (m[k] || 0) + (r.wert * p) / 100; })); return Object.entries(m).map(([k, x]) => ({ k, a: c.total ? (x / c.total) * 100 : 0 })).sort((a, b) => b.a - a.a); };
function risikoStufe(c) {
  const m = risikoModell(c);
  const einzel = c.rows.filter((r) => r.kategorie !== 'ETF').sort((a, b) => b.anteil - a.anteil)[0];
  const ki = kiStats(c).pct, usa = (verteilung(c, laenderOf).find((x) => x.k === 'USA') || { a: 0 }).a;
  const f = m.welt ? m.vol / m.welt : 1;
  const fx = f.toFixed(1).replace('.', ',');
  const teile = [
    { k: 'Schwankung', g: 0.35, v: fx + '× World', p: linie(f, [[0, 0], [1, 40], [1.3, 60], [2, 100]]), kurz: 'die Schwankung', t: `Dein Depot schwankt ${fx}-mal so stark wie der MSCI World (${pct1(m.vol)} statt ${pct1(m.welt)} im Jahr). Ohne Streuung wären es ${pct1(m.einzeln)}.` },
    { k: 'Größter Einzelwert', g: 0.2, v: einzel ? pct1(einzel.anteil) : '0 %', p: linie(einzel ? einzel.anteil : 0, [[0, 0], [10, 60], [20, 100]]), kurz: 'ein großer Einzelwert', t: einzel ? `${einzel.kurz || einzel.name} ist dein größter Einzelwert. Fällt er um die Hälfte, verlierst du ${eur0(einzel.wert / 2)}. Grenze: 10 %.` : 'Du hast keine Einzelwerte.' },
    { k: 'KI-Abhängigkeit', g: 0.15, v: pct1(ki), p: linie(ki, [[0, 0], [40, 60], [70, 100]]), kurz: 'die KI-Abhängigkeit', t: `So viel deines Depots hängt geschätzt am KI-Boom, auch über die ETFs. Fallen KI-Werte um 40 %, kostet das rund ${eur0(((c.total * ki) / 100) * 0.4)}. Grenze: 40 %.` },
    { k: 'USA und Dollar', g: 0.15, v: pct1(usa), p: linie(usa, [[0, 0], [65, 60], [90, 100]]), kurz: 'der hohe USA-Anteil', t: `Verliert der Dollar 10 % zum Euro, kostet das rund ${eur0(((c.total * usa) / 100) * 0.1)}, auch wenn die Aktien stabil bleiben. Grenze: 65 %.` },
    { k: 'Spekulatives', g: 0.15, v: pct1(c.spek), p: linie(c.spek, [[0, 0], [10, 60], [20, 100]]), kurz: 'der spekulative Anteil', t: `${c.rows.filter((r) => r.spekulativ).map((r) => r.kurz || r.name).join(', ') || 'Nichts'} – im schlimmsten Fall ist dieses Geld weg: ${eur0((c.total * c.spek) / 100)}. Grenze: 10 %.` }
  ];
  const score = Math.round(teile.reduce((a, x) => a + x.p * x.g, 0));
  const stufe = score < 25 ? 'Niedrig' : score < 45 ? 'Moderat' : score < 60 ? 'Erhöht' : 'Hoch';
  return { m, teile, score, stufe, usa, ki, col: score < 45 ? 'var(--green)' : score < 60 ? 'var(--amber)' : 'var(--red)', cls: score < 45 ? 'pos' : score < 60 ? 'warn' : 'neg' };
}
const ampel = (p) => (p >= 60 ? 'var(--red)' : p >= 40 ? 'var(--amber)' : 'var(--green)');
const rkOffen = new Set();
let crashFall = 30;

function zeichneGauge(st) {
  const svg = $('rk-gauge'); svg.replaceChildren(); svg.setAttribute('aria-label', `Risikostufe ${st.stufe}, ${st.score} von 100`);
  const punkt = (p, rad) => { const a = Math.PI * (1 - p / 100); return [100 + rad * Math.cos(a), 100 - rad * Math.sin(a)]; };
  const mk = (n, at) => { const x = document.createElementNS('http://www.w3.org/2000/svg', n); Object.entries(at).forEach(([k, v]) => x.setAttribute(k, v)); svg.append(x); };
  [[0, 25, 'var(--green)', 0.55], [25, 45, 'var(--green)', 1], [45, 60, 'var(--amber)', 1], [60, 100, 'var(--red)', 1]].forEach(([a, b, col, sat]) => {
    const [x0, y0] = punkt(a + 0.7, 88), [x1, y1] = punkt(b - 0.7, 88);
    mk('path', { d: `M${x0} ${y0}A88 88 0 0 1 ${x1} ${y1}`, fill: 'none', stroke: col, 'stroke-width': 7, opacity: st.score >= a && (st.score < b || b === 100) ? 1 : 0.22 * sat });
  });
  const [x, y] = punkt(st.score, 88); mk('circle', { cx: x, cy: y, r: 7.5, fill: 'var(--fg)', stroke: 'var(--card)', 'stroke-width': 4 });
}
function zeigeCrash(c, m) {
  const f = crashFall / 100, v = m.crash(f), rest = c.total - v, p = c.total ? v / c.total : 0;
  const cs = cash.reduce((a, x) => a + Number(x.betrag || 0), 0);
  $('rk-sv').textContent = '−' + crashFall + ' %'; $('rk-slider').value = crashFall;
  $('rk-crash').textContent = '−' + eur0(v); $('rk-crash2').textContent = `−${pct1(p * 100)} · dein Depot wäre noch ${eur0(rest)} wert`;
  const l = $('rk-crash-kv'); l.replaceChildren(kv('Nötig, um das aufzuholen', rest > 0 ? '+' + pct1((v / rest) * 100) : '—'));
  if (cs) l.append(kv('Mit deinem Bargeld', `nur −${pct1((v / (c.total + cs)) * 100)}`));
}
$('rk-slider').addEventListener('input', (e) => { crashFall = Number(e.target.value); const c = compute(state); zeigeCrash(c, risikoModell(c)); });

function renderRisk(c) {
  if (!c.rows.length) return;
  const st = risikoStufe(c), m = st.m;
  ['1y', '5y'].forEach((r) => { if (!remote[r] && !remoteFail[r]) loadVerlauf(r); });

  // Stufe
  zeichneGauge(st);
  $('rk-stufe').textContent = st.stufe; $('rk-stufe').className = st.cls; $('rk-score').textContent = st.score + ' von 100';
  const max = [...st.teile].sort((a, b) => b.p - a.p)[0];
  const f = m.vol / m.welt;
  $('rk-satz').textContent = `Dein Depot schwankt ${f > 1.08 ? 'stärker als' : f < 0.92 ? 'weniger als' : 'etwa so stark wie'} der MSCI World.` + (max.k === 'Schwankung' ? ` Vor allem wegen ${m.traeger.filter((x) => x.risk > x.w && x.risk >= 4).sort((a, b) => (b.risk - b.w) - (a.risk - a.w)).slice(0, 2).map((x) => x.r.kurz || x.r.name).join(' und ') || 'der Einzelwerte'}.` : ` Am kritischsten ist ${max.kurz}.`);
  $('rk-vol').textContent = '±' + pct1(m.vol); $('rk-vol2').textContent = '±' + eur0((c.total * m.vol) / 100);
  $('rk-monat').textContent = '−' + eur0(((c.total * m.vol) / 100 / Math.sqrt(12)) * 1.645);
  const gv = gewinnVerlauf(c, 0);
  if (gv) { let hoch = 0, tief = 0, wann = ''; gv.pts.forEach((x) => { hoch = Math.max(hoch, x.g); if (x.g - hoch < tief) { tief = x.g - hoch; wann = x.d; } }); $('rk-dd').textContent = minus(sEur0(tief)); $('rk-dd2').textContent = wann ? 'bis ' + new Date(wann).toLocaleDateString('de-DE', { month: 'short', year: 'numeric' }) : ''; }
  const tl0 = $('rk-teile'); tl0.replaceChildren();
  st.teile.forEach((t) => {
    const d = el('div', 'rt'), b = el('button'), bar = el('div', 'wbar'), i = el('i'), p = el('p', null, t.t);
    b.type = 'button'; i.style.width = Math.max(4, t.p) + '%'; i.style.background = ampel(t.p); bar.append(i);
    b.append(el('span', null, t.k), el('span', 'v', t.v), bar); p.hidden = !rkOffen.has(t.k); b.setAttribute('aria-expanded', String(!p.hidden));
    b.addEventListener('click', () => { p.hidden = !p.hidden; b.setAttribute('aria-expanded', String(!p.hidden)); if (p.hidden) rkOffen.delete(t.k); else rkOffen.add(t.k); });
    d.append(b, p); tl0.append(d);
  });

  // Crash und echte Krisen
  zeigeCrash(c, m);
  const kl = $('rk-krisen'); kl.replaceChildren();
  m.krisen.forEach((k) => {
    const d = el('div', 'kr'), pz = c.total ? (k.eur / c.total) * 100 : 0;
    d.append(el('span', null, k.n), el('span', 'r neg', minus(sEur0(k.eur))), el('span', 'muted small', k.z), el('span', 'r muted small', `${sPct1(pz)}${k.welt != null ? ' · World ' + sPct1(k.welt) : ''}`)); kl.append(d);
  });
  if (!m.krisen.length) kl.append(el('p', 'empty', 'Noch keine Krisendaten geladen.'));

  // Risikoträger
  const tz = (box, liste) => { box.replaceChildren(); const mx = Math.max(1, ...m.traeger.map((x) => Math.max(x.w, x.risk))); liste.forEach((x) => {
    const b = el('button', 'tr'), f = x.w ? x.risk / x.w : 0; b.type = 'button';
    const kopf = el('div', 'tr-k'), urteil = f >= 1.15 ? 'mehr Risiko als Gewicht' : f <= 0.87 ? 'weniger Risiko als Gewicht' : 'Risiko wie Gewicht';
    kopf.append(el('span', 'n', x.r.kurz || x.r.name), el('span', 'small ' + (f >= 1.5 ? 'neg' : f >= 1.15 ? 'warn' : f <= 0.87 ? 'pos' : 'muted'), `${f.toFixed(1).replace('.', ',')}× · ${urteil}`));
    const zeile = (t, v, col) => { const z = el('div', 'tr-z'), bar = el('div', 'wbar'), q = el('i'); q.style.width = (Math.max(0, v) / mx) * 100 + '%'; q.style.background = col; bar.append(q); z.append(el('span', 'muted small', t), bar, el('span', 'p', pct1(v))); return z; };
    b.append(kopf, zeile('Depot', x.w, 'var(--c-world)'), zeile('Risiko', x.risk, 'var(--accent)')); b.addEventListener('click', () => openSheet(x.r.id)); box.append(b); }); };
  tz($('rk-traeger'), m.traeger.slice(0, 6)); tz($('rk-traeger2'), m.traeger.slice(6)); $('rk-tm').hidden = m.traeger.length <= 6;
  const treiber = m.traeger.filter((x) => x.risk >= 4 && x.w > 0).sort((a, b) => b.risk / b.w - a.risk / a.w)[0];
  $('rk-traeger-satz').textContent = treiber && treiber.risk / treiber.w > 1.4 ? `${treiber.r.kurz || treiber.r.name} macht nur ${pct1(treiber.w)} deines Depots aus, bringt aber ${pct1(treiber.risk)} des Risikos.` : 'Kein Wert bringt deutlich mehr Risiko, als sein Gewicht erwarten lässt.';

  // To-dos: höchstens einer je Position
  const todos = [], name = (r) => r.kurz || r.name;
  const add = (p, t, s, id) => { if (!id || !todos.some((x) => x.id === id)) todos.push({ p, t, s, id }); };
  c.risiko.filter((r) => r.perf <= -20).sort((a, b) => a.perf - b.perf).forEach((r) => add(1, `${name(r)}: These prüfen`, `${sPct1(r.perf)} seit Kauf${r.jpm === 'Underweight' ? ', JP Morgan rät zum Untergewichten' : ''}. Gilt dein Kaufgrund noch?`, r.id));
  c.risiko.filter((r) => r.jpm === 'Underweight').forEach((r) => add(1, `${name(r)}: nicht aufstocken`, 'JP Morgan rät zum Untergewichten.', r.id));
  st.teile.filter((t) => t.p >= 60).forEach((t) => add(1, `${t.k} über der Grenze`, `${t.v}. Neues Geld eher in andere Bereiche lenken.`));
  if (treiber && treiber.risk / treiber.w >= 2) add(2, `${name(treiber.r)}: nicht aufstocken`, `Trägt ${pct1(treiber.risk)} des Risikos bei ${pct1(treiber.w)} Gewicht.`, treiber.r.id);
  const br = verteilung(c, branchenOf), tech = (br.find((x) => x.k === 'Tech & Kommunikation') || { a: 0 }).a;
  if (tech > 35) add(2, `Tech-Anteil ${pct1(tech)}`, 'Neues Geld nicht in weitere Tech-Einzelwerte.');
  c.risiko.filter((r) => r.perf >= 50 && r.anteil >= 6).forEach((r) => add(2, `${name(r)}: Gewinn absichern?`, `${sPct1(r.perf)} im Plus bei ${pct1(r.anteil)} Gewicht. Stop-Loss oder Teilverkauf überlegen.`, r.id));
  const ohneThese = c.risiko.filter((r) => !r.geprueft).length;
  if (ohneThese) add(3, `${ohneThese} Kaufgründe noch nie geprüft`, 'Position öffnen und „These heute geprüft“ abhaken.');
  const ohneJpm = c.rows.filter((r) => r.kategorie === 'Aktie' && !r.jpm).length;
  if (ohneJpm) add(3, `JP-Morgan-Einstufung fehlt bei ${ohneJpm} Aktien`, 'Unter „Bearbeiten“ eintragen, wenn du sie nutzt.');
  todos.sort((a, b) => a.p - b.p);
  const tz2 = (box, liste) => { box.replaceChildren(); liste.forEach((x) => { const b = el('button', 'todo'), d = el('span', 'dot'), s = el('span'); b.type = 'button'; d.style.marginLeft = '0'; d.style.background = x.p === 1 ? 'var(--red)' : x.p === 2 ? 'var(--amber)' : 'var(--muted)'; s.append(el('b', null, x.t), el('small', null, x.s)); b.append(d, s); if (x.id) b.addEventListener('click', () => openSheet(x.id)); box.append(b); }); };
  tz2($('todo-list'), todos.slice(0, 3)); tz2($('todo-rest'), todos.slice(3)); $('todo-mehr').hidden = todos.length <= 3; $('todo-n').textContent = String(todos.length - 3);
  if (!todos.length) $('todo-list').append(el('p', 'empty', 'Nichts zu tun – alles im grünen Bereich.'));

  // Branchen
  if (br[0]) $('s-br').textContent = br[0].k + ' ' + pct1(br[0].a);
  const bl = $('branche-list'); bl.replaceChildren();
  const bmax = Math.max(1, ...br.map((x) => x.a));
  br.forEach((x) => {
    const row = el('div', 'wrow'); const bar = el('div', 'wbar'); const fill = el('i');
    fill.style.width = (x.a / bmax) * 100 + '%'; fill.style.background = x.k === 'Tech & Kommunikation' && x.a > 35 ? 'var(--amber)' : 'var(--c-etf)';
    bar.append(fill); row.append(el('span', 'n', x.k), bar, el('span', 'p', pct1(x.a))); bl.append(row);
  });

  // Positionen im Check
  const nP = c.risiko.filter((r) => r.status === 'Prüfen').length; $('s-check').textContent = nP ? nP + ' prüfen' : 'OK'; $('s-check').className = 'acc-s ' + (nP ? 'neg' : 'pos');
  const lg = $('rcat-legend'); lg.replaceChildren();
  Object.entries(RCAT).forEach(([k, col]) => { const s = el('span', 'lg'); const sw = el('span', 'sw'); sw.style.background = col; s.append(sw, document.createTextNode(k)); lg.append(s); });
  const rl = $('risk-list'); rl.replaceChildren();
  c.risiko.forEach((r) => rl.append(riskRow(r)));
  $('rk-info').textContent = (PRIV.risikodaten ? `Schwankungen und Zusammenhänge sind aus zwei Jahren Wochenkursen in Euro gemessen (Stand ${dDate(PRIV.risikodaten.stand)}) und werden mit deinen aktuellen Gewichten verrechnet. ` : 'Gemessene Risikodaten sind noch nicht geladen, deshalb gelten Faustregeln. ')
    + 'Beim Crash-Regler zählt, wie stark jeder Wert in Corona-Crash und Zollschock im Vergleich zum MSCI World gefallen ist. Rocket Lab gab es beim Corona-Crash noch nicht, dort ist es geschätzt.' + (m.ohneDaten.length && PRIV.risikodaten ? ` Faustregel für: ${m.ohneDaten.join(', ')}.` : '');
}

/* ================= Navigation ================= */
let current = 'home';
function show(view) {
  ['setup', 'home', 'pos', 'div', 'risk', 'analyse', 'settings'].forEach((v) => { $('view-' + v).hidden = v !== view; });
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
  if (risk) { const card = riskCard(risk); dr.append(card); }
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
  $('f-kauf').value = r ? ((extra[r.id] || {}).kauf || '') : '';
  $('f-kauf-hint').textContent = r && PRIV.kaeufe[r.id] ? (PRIV.kaeufe[r.id].some((x) => x[2]) ? 'Ein Teil ist geschätzt (' + dDate(PRIV.kaeufe[r.id].find((x) => x[2])[0]) + '). Echtes Datum hier eintragen.' : 'Kaufhistorie aus Broker-Daten vorhanden – wird nicht gebraucht.') : r && PRIV.kaufSchaetz[r.id] ? 'Bisher geschätzt: ' + dDate(PRIV.kaufSchaetz[r.id]) : '';
  $('f-jpm').value = r ? r.jpm || '' : '';
  $('f-jpm-ziel').value = r && r.jpmZiel ? r.jpmZiel : '';
  $('f-jpm-datum').value = r ? r.jpmDatum || '' : '';
  $('d-delete').hidden = !r; $('d-edit').open = !r;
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
    if (sid) { extra[sid] = { jpm: pos.jpm, jpmZiel: pos.jpmZiel, jpmDatum: pos.jpmDatum, ki: $('f-ki').value === '' ? null : Number($('f-ki').value), kauf: $('f-kauf').value || null }; LS.set('dj_extra', extra); }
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
  loading = true; $('btn-refresh').classList.add('busy'); if (!silent) setPtr('loading');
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
    await ladePrivat();
    autoDividenden(compute(state).rows);
    if (!silent) toast(fehler ? `Aktualisiert – ${fehler} Kurs(e) fehlen` : 'Kurse aktualisiert');
  } catch (err) {
    toast('Fehler: ' + err.message);
  } finally { loading = false; $('btn-refresh').classList.remove('busy'); setPtr('idle'); }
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

$('btn-refresh').addEventListener('click', () => refresh());

let toastT;
function toast(t) { const x = $('toast'); x.textContent = t; x.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { x.hidden = true; }, 2600); }

/* ================= iPhone: Leiste ganz nach unten ================= */
function lueckeMessen() {
  if (!navigator.standalone) return;
  const root = document.documentElement;
  const probe = el('div'); probe.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:env(safe-area-inset-top,0px);visibility:hidden';
  document.body.append(probe);
  const b = probe.getBoundingClientRect(); probe.remove();
  const quer = window.innerWidth > window.innerHeight;
  const hoehe = quer ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
  const luecke = hoehe - b.bottom;
  // nur genau dieser Fehler: die Lücke ist so hoch wie die Statusleiste
  root.style.setProperty('--luecke', b.height > 0 && Math.abs(luecke - b.height) <= 4 ? luecke + 'px' : '0px');
}
lueckeMessen();
['resize', 'orientationchange', 'pageshow'].forEach((n) => window.addEventListener(n, () => { lueckeMessen(); setTimeout(lueckeMessen, 400); }));

/* ================= Start ================= */
$('set-url').value = cfg.url; $('set-token').value = cfg.token;
$('p-rate').value = plan.rate; $('p-world').value = plan.ziele.world; $('p-em').value = plan.ziele.em; $('p-europe').value = plan.ziele.europe;
$('p-frei').value = tax.freibetrag; $('t-datum').value = today();
if (cfg.url && cfg.token) { show('home'); render(); refresh(true); } else { show('setup'); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && cfg.url && state && Date.now() - new Date(state.zeit || 0).getTime() > 5 * 60e3) refresh(true); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
