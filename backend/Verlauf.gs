/**
 * Depot – Kursverläufe (Ergänzung zum Backend)
 *
 * Liefert für die App den Verlauf deines Depots (heutige Stückzahlen × historische Kurse,
 * alles in Euro) und zum Vergleich den MSCI World (iShares Core MSCI World, EUNL.DE).
 *
 * Aufruf aus der App: action=verlauf&range=1mo|3mo|1y|5y
 */

/* Ersetzt handle_ aus der Datei "Depot" (diese Datei wird danach geladen und gewinnt).
   Gleich wie vorher, nur mit der zusätzlichen Aktion "verlauf". So musst du "Depot" nicht ändern. */
function handle_(p) {
  try {
    const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token) return json_({ error: 'Backend noch nicht eingerichtet – setup() ausführen.' });
    if (String(p.token || '') !== token) return json_({ error: 'Falscher Zugangscode' });

    switch (p.action) {
      case 'all': {
        const positionen = readPositionen_();
        const kurse = getKurse_(positionen.map(function (x) { return x.symbol; }).filter(String));
        return json_({ positionen: positionen, kurse: kurse, zeit: new Date().toISOString() });
      }
      case 'save': {
        const pos = typeof p.position === 'string' ? JSON.parse(p.position) : p.position;
        savePosition_(pos);
        return json_({ ok: true, positionen: readPositionen_() });
      }
      case 'delete': {
        deletePosition_(String(p.id || ''));
        return json_({ ok: true, positionen: readPositionen_() });
      }
      case 'kurs': {
        return json_({ kurse: getKurse_([String(p.symbol || '')]) });
      }
      case 'verlauf': {
        return json_(verlauf_(p));
      }
      case 'privat': {
        return json_({ privat: privat_() });
      }
      case 'dividenden': {
        return json_(dividenden_());
      }
      default:
        return json_({ error: 'Unbekannte Aktion' });
    }
  } catch (err) {
    return json_({ error: String(err && err.message ? err.message : err) });
  }
}

const VERLAUF_BENCHMARK = 'EUNL.DE';
const VERLAUF_RANGES = { '1mo': '1d', '3mo': '1d', '1y': '1d', '5y': '1wk' };

function verlauf_(p) {
  const range = VERLAUF_RANGES[p.range] ? p.range : '1y';
  const interval = VERLAUF_RANGES[range];
  const cache = CacheService.getScriptCache();
  const key = 'verlauf_' + range;
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  const positionen = readPositionen_().filter(function (x) { return x.symbol && x.stueck > 0; });
  const symbole = positionen.map(function (x) { return x.symbol; });
  if (symbole.indexOf(VERLAUF_BENCHMARK) < 0) symbole.push(VERLAUF_BENCHMARK);
  const uniq = symbole.filter(function (s, i) { return symbole.indexOf(s) === i; });

  const reihen = historie_(uniq, range, interval);

  // Fremdwährungen (z. B. USD, DKK) in Euro umrechnen
  const waehrungen = [];
  Object.keys(reihen).forEach(function (s) {
    const w = reihen[s].waehrung;
    if (w && w !== 'EUR' && waehrungen.indexOf(w) < 0) waehrungen.push(w);
  });
  const fx = historie_(waehrungen.map(function (w) { return w + 'EUR=X'; }), range, interval);

  // Zeitachse: Handelstage des MSCI-World-ETF
  const bench = reihen[VERLAUF_BENCHMARK];
  if (!bench || !bench.punkte.length) return { error: 'Kein Verlauf für den MSCI World gefunden' };
  const tage = bench.punkte.map(function (x) { return x[0]; });

  const inEur = {};
  const fehlend = [];
  positionen.forEach(function (pos) {
    const r = reihen[pos.symbol];
    if (!r || !r.punkte.length) { fehlend.push(pos.name); return; }
    const kurs = auffuellen_(r.punkte, tage);
    let faktor = tage.map(function () { return 1; });
    if (r.waehrung && r.waehrung !== 'EUR') {
      const f = fx[r.waehrung + 'EUR=X'];
      if (!f || !f.punkte.length) { fehlend.push(pos.name); return; }
      faktor = auffuellen_(f.punkte, tage);
    }
    inEur[pos.id] = tage.map(function (_, i) { return kurs[i] == null || faktor[i] == null ? null : kurs[i] * faktor[i]; });
  });

  const benchKurs = auffuellen_(bench.punkte, tage);
  const punkte = [];
  tage.forEach(function (d, i) {
    let w = 0, ok = true;
    positionen.forEach(function (pos) {
      if (!inEur[pos.id]) return;
      const k = inEur[pos.id][i];
      if (k == null) ok = false; else w += pos.stueck * k;
    });
    if (ok) punkte.push({ d: d, w: Math.round(w * 100) / 100, world: Math.round(benchKurs[i] * 10000) / 10000 });
  });

  const out = { range: range, punkte: punkte, fehlend: fehlend, zeit: new Date().toISOString() };
  try { cache.put(key, JSON.stringify(out), 6 * 3600); } catch (e) { /* zu groß für den Cache – egal */ }
  return out;
}

// Holt Schlusskurse je Symbol: { SYMBOL: { waehrung, punkte: [[yyyy-mm-dd, kurs], ...] } }
function historie_(symbols, range, interval) {
  if (!symbols.length) return {};
  const reqs = symbols.map(function (s) {
    return {
      url: 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(s) + '?range=' + range + '&interval=' + interval,
      muteHttpExceptions: true,
      headers: { 'User-Agent': 'Mozilla/5.0' }
    };
  });
  const res = UrlFetchApp.fetchAll(reqs);
  const out = {};
  res.forEach(function (r, i) {
    const s = symbols[i];
    try {
      const data = JSON.parse(r.getContentText()).chart.result[0];
      const ts = data.timestamp || [];
      const close = (data.indicators.adjclose && data.indicators.adjclose[0].adjclose) || data.indicators.quote[0].close || [];
      const punkte = [];
      ts.forEach(function (t, j) {
        if (close[j] == null) return;
        const d = Utilities.formatDate(new Date(t * 1000), 'Europe/Berlin', 'yyyy-MM-dd');
        if (punkte.length && punkte[punkte.length - 1][0] === d) punkte[punkte.length - 1][1] = close[j];
        else punkte.push([d, close[j]]);
      });
      out[s] = { waehrung: String(data.meta.currency || 'EUR'), punkte: punkte };
    } catch (err) {
      out[s] = { waehrung: '', punkte: [] };
    }
  });
  return out;
}

// Legt eine Kursreihe auf die Zeitachse: letzter bekannter Kurs bis zum jeweiligen Tag
function auffuellen_(punkte, tage) {
  const out = [];
  let j = 0, letzter = null;
  tage.forEach(function (d) {
    while (j < punkte.length && punkte[j][0] <= d) { letzter = punkte[j][1]; j++; }
    out.push(letzter);
  });
  return out;
}


/* Dividenden-Historie der Einzelaktien (Yahoo, letzte 2 Jahre): Ex-Tag und Betrag je Aktie in Originalwährung,
   dazu der aktuelle Wechselkurs in Euro. Die App rechnet daraus mit deinen Stückzahlen die Dividende aus. */
function dividenden_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('dividenden');
  if (hit) return JSON.parse(hit);
  const positionen = readPositionen_().filter(function (x) { return x.symbol && x.kategorie !== 'ETF' && x.kategorie !== 'Krypto'; });
  const reqs = positionen.map(function (x) {
    return {
      url: 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(x.symbol) + '?range=2y&interval=1mo&events=div',
      muteHttpExceptions: true,
      headers: { 'User-Agent': 'Mozilla/5.0' }
    };
  });
  const res = reqs.length ? UrlFetchApp.fetchAll(reqs) : [];
  const out = { aktien: {}, fx: {}, zeit: new Date().toISOString() };
  const waehrungen = [];
  res.forEach(function (r, i) {
    const pos = positionen[i];
    try {
      const j = JSON.parse(r.getContentText());
      const c = j.chart && j.chart.result && j.chart.result[0];
      if (!c) return;
      const w = c.meta && c.meta.currency || 'USD';
      const ev = (c.events && c.events.dividends) || {};
      const divs = Object.keys(ev).map(function (k) {
        const d = ev[k];
        return [Utilities.formatDate(new Date(d.date * 1000), 'Europe/Berlin', 'yyyy-MM-dd'), d.amount];
      }).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
      out.aktien[pos.id] = { symbol: pos.symbol, waehrung: w, divs: divs };
      if (w !== 'EUR' && waehrungen.indexOf(w) < 0) waehrungen.push(w);
    } catch (e) { /* Aktie überspringen */ }
  });
  const fxKurse = getKurse_(waehrungen.map(function (w) { return w + 'EUR=X'; }));
  waehrungen.forEach(function (w) {
    const k = fxKurse[w + 'EUR=X'];
    out.fx[w] = k && k.kurs ? k.kurs : null;
  });
  try { cache.put('dividenden', JSON.stringify(out), 6 * 3600); } catch (e) {}
  return out;
}

/* Private Daten (Dividenden, Käufe, Bargeld …) aus dem Tabellenblatt "Privat": Spalte A = Schlüssel, Spalte B = JSON.
   Wird nur mit gültigem Zugangscode ausgeliefert. */
function privat_() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  const sh = SpreadsheetApp.openById(id).getSheetByName('Privat');
  if (!sh || sh.getLastRow() < 1) return null;
  const out = {};
  sh.getRange(1, 1, sh.getLastRow(), 2).getValues().forEach(function (r) {
    if (r[0] === '' || r[1] === '') return;
    out[String(r[0])] = JSON.parse(String(r[1]));
  });
  return out;
}
