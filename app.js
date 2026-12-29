(() => {
'use strict';

// Kammer: Speisekammer einer Gruppe. Jede Bewegung ist ein Ereignis (Einkauf, Rausnehmen, Öffnen, Verbrauch,
// Korrektur, Rückgängig). Der Bestand wird daraus berechnet. So lassen sich Geräte ohne Konflikt zusammenführen.
const VERSION = 'kammer-v1';
const SUPA = {
  url: 'https://oyesontlhecbtqshhgtk.supabase.co',
  key: 'sb_publishable_18GRmrCwrUodSpv_-oZXGQ_VgpPFkkk',   // öffentlicher Schlüssel, gleiche Datenbank wie Lager
  tabelle: localStorage.getItem('kammer.tabelle') || 'kammer_bestand'   // nur für Tests umschaltbar
};
const TAG = 86400000;
const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

// ---- Datum -------------------------------------------------------------
const isoVon = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const heuteIso = () => isoVon(new Date());
function addTageIso(iso, n) { const [y, m, d] = iso.split('-').map(Number); return isoVon(new Date(y, m - 1, d + n)); }
function tageBis(iso) {   // 0 = heute, negativ = schon vorbei
  const [y, m, d] = iso.split('-').map(Number);
  const h = new Date();
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(h.getFullYear(), h.getMonth(), h.getDate())) / TAG);
}
const deutsch = (iso) => { if (!iso) return '–'; const [y, m, d] = iso.split('-'); return `${Number(d)}.${Number(m)}.${y}`; };
const fmtKurz = (ms) => { const d = new Date(ms); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}. ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const uhrzeit = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

// Richtwerte aus Kassenbon-Namen: Haltbarkeit ungeöffnet (Tage) und nach dem Öffnen (Tage). Schätzung, keine Garantie.
const RICHTWERTE = [
  [/tomatenmark|passierte|gehackte tomaten|dosentomaten|konserve/i, 'Konserven', 730, 5],
  [/saft\b|nektar|schorle/i, 'Getränke', 180, 5],
  [/chips|flips/i, 'Süßes/Snacks', 120, 14],
  [/milch|sahne|schmand|kefir/i, 'Milchprodukt', 10, 3],
  [/joghurt|quark|skyr|pudding/i, 'Milchprodukt', 14, 3],
  [/käse|kaese|gouda|mozzarella|emmentaler/i, 'Käse', 30, 7],
  [/butter|margarine/i, 'Fett', 60, 30],
  [/eier(?!nudel|spätzle|salat|likör)/i, 'Eier', 28, 7],
  [/brot|brötchen|broetchen|toast|baguette|semmel/i, 'Brot', 5, 3],
  [/hack|fleisch|hähnchen|haehnchen|huhn|schnitzel|lachs|fisch|geflügel|gefluegel/i, 'Fleisch/Fisch', 2, 2],
  [/wurst|schinken|aufschnitt|salami/i, 'Wurst', 7, 3],
  [/salat|obst|apfel|äpfel|banane|birne|orange|gemüse|gemuese|tomate|gurke|paprika|möhre|moehre|karotte|kartoffel|zwiebel|zitrone/i, 'Obst/Gemüse', 7, 3],
  [/saft|limo|cola|sprudel|mineral|wasser|schorle|getränk|getraenk/i, 'Getränke', 180, 5],
  [/konserve|dose|bohnen|mais|tomatenmark|ravioli|erbsen/i, 'Konserven', 730, 3],
  [/nudel|pasta|spaghetti|reis|couscous|haferflocken/i, 'Trockenware', 365, 30],
  [/mehl|zucker|salz|backpulver|stärke|staerke/i, 'Backzutaten', 365, 60],
  [/(^|\s)(öl|oel)|essig|ketchup|senf|mayo|soße|sosse|sauce/i, 'Würzen', 365, 60],
  [/kaffee|tee\b|kakao/i, 'Kaffee/Tee', 180, 30],
  [/müsli|muesli|cornflakes|cerealien|flocken|honig|marmelade|nutella|aufstrich/i, 'Frühstück', 180, 30],
  [/keks|kuchen|schoko|chips|snack|riegel|gebäck|gebaeck|bonbon/i, 'Süßes/Snacks', 120, 14],
  [/desinfekt|reinig|spül|spuel|putz|folie|tab(s)?\b|papier|handschuh|müll|muell/i, 'Verbrauchsmaterial', 1000, 365]
];
function richtwert(name) {
  for (const [re, kategorie, mhdTage, oeffnungsTage] of RICHTWERTE) if (re.test(name)) return { kategorie, mhdTage, oeffnungsTage };
  return { kategorie: 'Sonstiges', mhdTage: 180, oeffnungsTage: 7 };
}

// ---- Symbole (Linien-Stil, 24 px) ---------------------------------------
const ICON = {
  glas: '<path d="M8 3h8v3H8z"/><path d="M7 6h10l1 3v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9z"/><path d="M9 13h6"/>',
  raus: '<path d="M4 13v6h16v-6"/><path d="M12 15V3"/><path d="M8 7l4-4 4 4"/>',
  tasche: '<path d="M6 8h12l1 12H5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  uhr: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  mehr: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
  suche: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  kamera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5"/><path d="M12 18v.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  offen: '<path d="M4 11h16v9H4z"/><path d="M6 11l1.5-5L16 8"/>',
  haken: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  korr: '<path d="M7 7h10M7 17h10"/><path d="M12 4v6M12 14v6" opacity=".0"/><path d="M9 4l-3 3 3 3M15 14l3 3-3 3"/>',
  zurueck: '<path d="M9 7L4 12l5 5"/><path d="M4 12h11a5 5 0 0 1 0 10" transform="translate(0 -5)"/>',
  leer: '<path d="M3 8l9-5 9 5v9l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v9"/>',
  milch: '<path d="M8 3h8l2 4v14H6V7z"/><path d="M6 7h12"/><path d="M9 13h6"/>',
  kaese: '<path d="M3 18V10L21 5v13z"/><circle cx="8" cy="14" r="1.2"/><circle cx="14.5" cy="11" r="1.2"/><circle cx="17" cy="15" r="1"/>',
  butter: '<rect x="4" y="9" width="16" height="9" rx="2"/><path d="M4 13h16"/>',
  ei: '<path d="M12 3c4 0 6 6 6 10a6 6 0 0 1-12 0c0-4 2-10 6-10z"/>',
  brot: '<path d="M5 10a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v1a2 2 0 0 1-1 1.7V19H6v-6.3A2 2 0 0 1 5 11z"/>',
  fisch: '<path d="M3 12c3-5 9-6 14-2l4-3v10l-4-3c-5 4-11 3-14-2z"/><circle cx="8" cy="11.5" r=".9" fill="currentColor"/>',
  wurst: '<path d="M5 16l9-9a3 3 0 0 1 4 4l-9 9a3 3 0 0 1-4-4z"/><path d="M12 9l3 3"/>',
  apfel: '<path d="M12 7c-3-2-7 0-7 5 0 4 2 8 4 8 1 0 1.5-.5 3-.5s2 .5 3 .5c2 0 4-4 4-8 0-5-4-7-7-5z"/><path d="M12 7c0-2 1-3 3-4"/>',
  flasche: '<path d="M10 3h4v4l2 3v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10l2-3z"/><path d="M8 13h8"/>',
  dose: '<path d="M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3z"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
  schale: '<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M9 7l1 2M12 6v3M15 7l-1 2"/>',
  mehlsack: '<path d="M7 4h10l1 4H6z"/><path d="M6 8l-1 12h14L18 8"/><path d="M9 13h6"/>',
  wuerze: '<path d="M9 3h6v3H9z"/><path d="M8 6h8v14a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z"/><path d="M12 11c-1.5 2-2 3-2 4a2 2 0 0 0 4 0c0-1-.5-2-2-4z"/>',
  tasse: '<path d="M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 9h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M8 3v2M11 3v2"/>',
  sonne: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
  keks: '<circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1" fill="currentColor"/><circle cx="15" cy="9" r="1" fill="currentColor"/><circle cx="14" cy="15" r="1" fill="currentColor"/><circle cx="8.5" cy="15" r=".8" fill="currentColor"/>',
  spray: '<path d="M9 3h4v3H9z"/><path d="M8 6h6v15H8z"/><path d="M14 4h3M14 7l3 1"/>'
};
const KATEGORIE_ICON = {
  'Milchprodukt': 'milch', 'Käse': 'kaese', 'Fett': 'butter', 'Eier': 'ei', 'Brot': 'brot', 'Fleisch/Fisch': 'fisch', 'Wurst': 'wurst',
  'Obst/Gemüse': 'apfel', 'Getränke': 'flasche', 'Konserven': 'dose', 'Trockenware': 'schale', 'Backzutaten': 'mehlsack', 'Würzen': 'wuerze',
  'Kaffee/Tee': 'tasse', 'Frühstück': 'sonne', 'Süßes/Snacks': 'keks', 'Verbrauchsmaterial': 'spray'
};
const ico = (name) => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name] || ICON.leer}</svg>`;
const leerHinweis = (text) => `<p class="leer">${ico('leer')}${text}</p>`;

// ---- Zustand und Speicher ---------------------------------------------
const GRUPPEN = ['1', '2', '3'];
let gruppe = localStorage.getItem('kammer.gruppe');
if (!GRUPPEN.includes(gruppe)) gruppe = null;
let doc = { produkte: {}, ereignisse: {} };
let bonEntwurf = [];
const bons = {};   // Prüfliste je Gruppe, damit ein Bon nicht in der falschen Gruppe landet
let undoFn = null;
const KEY = (g) => 'kammer.v1.g' + g;

// Die Daten kommen auch von anderen Geräten und aus Dateien: unbrauchbare Einträge weglassen
function sauber(d) {
  const ok = (id) => /^[\w-]+$/.test(id), aus = { produkte: {}, ereignisse: {} };
  for (const [id, p] of Object.entries((d && d.produkte) || {})) if (ok(id) && p) aus.produkte[id] = { ...p, id, name: String(p.name || 'Ohne Namen') };
  for (const [id, e] of Object.entries((d && d.ereignisse) || {})) if (ok(id) && e) aus.ereignisse[id] = { ...e, id, ...(e.menge === undefined ? {} : { menge: Math.max(0, Number(e.menge) || 0) }), ...(e.delta === undefined ? {} : { delta: Number(e.delta) || 0 }) };
  return aus;
}
function ladeDoc() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY(gruppe)));
    return sauber(d);
  } catch (e) { return { produkte: {}, ereignisse: {} }; }
}
function speichern() {
  try { localStorage.setItem(KEY(gruppe), JSON.stringify(doc)); }
  catch (e) { toast('Speicher auf dem Gerät ist voll. Bitte Sicherung speichern.'); }
  planeAbgleich();
}
function ereignis(typ, daten) {
  const e = { id: uid(), typ, zeit: Date.now(), ...daten };
  doc.ereignisse[e.id] = e;
  return e;
}
function produktFinden(name) {
  const n = norm(name);
  const alle = Object.values(doc.produkte).filter((p) => !p.geloescht);
  const genau = alle.find((p) => norm(p.name) === n);
  if (genau || n.length < 4) return genau || null;
  // Bon-Namen sind oft gekürzt („Haferfl.“) oder länger („Milch H-Milch“): Anfang gleich = dasselbe Produkt.
  // Ohne Punkt zählen nur ganze Wörter, sonst landet „Milch“ bei „Milchreis“ und „Apfelsaft“ bei „Apfel“
  const kurz = n.endsWith('.') ? n.slice(0, -1) : n + ' ';
  const ähnlich = alle.filter((p) => { const m = norm(p.name); return m.length >= 4 && (m.startsWith(kurz) || n.startsWith(m + ' ')); });
  return ähnlich.length === 1 ? ähnlich[0] : null;
}
function produktFuerName(name) {
  const vorhanden = produktFinden(name);
  if (vorhanden) return vorhanden;
  const r = richtwert(name);
  const p = { id: uid(), name: name.trim(), kategorie: r.kategorie, oeffnungsTage: r.oeffnungsTage, geaendert: Date.now() };
  doc.produkte[p.id] = p;
  return p;
}

// ---- Berechnung aus den Ereignissen -----------------------------------
function berechne() {
  const alle = Object.values(doc.ereignisse).sort((a, b) => a.zeit - b.zeit);
  const storniert = new Set(alle.filter((e) => e.typ === 'storno').map((e) => e.ref));
  const gueltig = alle.filter((e) => e.typ !== 'storno' && !storniert.has(e.id));
  const chargen = {};
  for (const e of gueltig) if (e.typ === 'eingang') chargen[e.id] = { id: e.id, produktId: e.produktId, menge: e.menge, rest: e.menge, mhd: e.mhd || '', zeit: e.zeit };
  for (const e of gueltig) if (e.typ === 'korrektur' && chargen[e.chargeId]) chargen[e.chargeId].rest += e.delta;
  const entnahmen = gueltig.filter((e) => e.typ === 'entnommen' && chargen[e.chargeId]);
  for (const e of entnahmen) chargen[e.chargeId].rest -= 1;
  const verbraucht = new Set(gueltig.filter((e) => e.typ === 'verbraucht').map((e) => e.ref));
  const geoeffnetAm = {};
  for (const e of gueltig) if (e.typ === 'geoeffnet') geoeffnetAm[e.ref] = e.zeit;
  const benutzung = entnahmen.filter((e) => !verbraucht.has(e.id)).map((e) => {
    const p = doc.produkte[e.produktId];
    const g = geoeffnetAm[e.id] || null;
    const mhd = chargen[e.chargeId].mhd;   // Öffnen verlängert nie über das aufgedruckte Datum hinaus
    const offen = g ? addTageIso(isoVon(new Date(g)), (p && p.oeffnungsTage) || 7) : null;
    return { id: e.id, produktId: e.produktId, zeit: e.zeit, geoeffnet: g,
      offenBis: offen && mhd && mhd < offen ? mhd : offen, person: e.person || '' };
  });
  return { chargen, benutzung, gueltig };
}

function produktSicht() {
  const b = berechne();
  const zeilen = Object.values(doc.produkte).filter((p) => !p.geloescht).map((p) => {
    const chargen = Object.values(b.chargen).filter((c) => c.produktId === p.id)
      .sort((x, y) => (x.mhd || '9999').localeCompare(y.mhd || '9999') || x.zeit - y.zeit);
    const bestand = chargen.reduce((s, c) => s + Math.max(0, c.rest), 0);
    const benutzt = b.benutzung.filter((u) => u.produktId === p.id);
    return { p, chargen, bestand, benutzt };
  });
  return { zeilen, benutzung: b.benutzung };
}

// Haltbarkeit: rot = bis morgen oder abgelaufen, gelb = innerhalb der Warnfrist, grün = genug Zeit, grau = leer
const warntage = () => { const w = parseInt(localStorage.getItem('kammer.warntage'), 10); return [1, 3, 5, 7].includes(w) ? w : 3; };
// Nahe Termine mit Tag zeigen, auch über den Jahreswechsel („bis 4.1.“ statt „bis 01/2027“)
function kurzDatum(iso) { const [y, m, d] = iso.split('-'); const t = tageBis(iso); return (+y === new Date().getFullYear() || (t >= 0 && t <= 90)) ? `${+d}.${+m}.` : `${m}/${y}`; }
function pilleText(t, iso, kurz) {
  if (t < 0) return 'abgelaufen';
  if (t === 0) return kurz ? 'heute' : 'läuft heute ab';
  if (t === 1) return kurz ? 'morgen' : 'läuft morgen ab';
  if (t <= warntage()) return kurz ? `in ${t} Tagen` : `läuft in ${t} Tagen ab`;
  return 'bis ' + kurzDatum(iso);
}
function ampel(z) {
  const punkte = [];
  for (const c of z.chargen) if (c.rest > 0 && c.mhd) punkte.push({ t: tageBis(c.mhd), iso: c.mhd });
  for (const u of z.benutzt) if (u.offenBis) punkte.push({ t: tageBis(u.offenBis), iso: u.offenBis });
  if (!punkte.length) return z.bestand > 0 ? { stufe: 'gruen', pille: 'ohne Datum', kurz: 'ohne Datum' } : { stufe: 'grau', pille: 'leer', kurz: 'leer' };
  const m = punkte.reduce((a, b) => (b.t < a.t ? b : a));
  const stufe = m.t <= 1 ? 'rot' : m.t <= warntage() ? 'gelb' : 'gruen';
  return { stufe, pille: pilleText(m.t, m.iso), kurz: pilleText(m.t, m.iso, true), t: m.t };
}
const RANG = { rot: 0, gelb: 1, gruen: 2, grau: 3 };
const nachAmpel = (x, y) => RANG[x.a.stufe] - RANG[y.a.stufe] || x.p.name.localeCompare(y.p.name, 'de');

function warnungen() {
  const out = [];
  for (const z of produktSicht().zeilen) {
    for (const c of z.chargen) if (c.rest > 0 && c.mhd && tageBis(c.mhd) <= warntage()) out.push({ name: z.p.name, t: tageBis(c.mhd), art: 'verschlossen', datum: c.mhd });
    for (const u of z.benutzt) if (u.offenBis && tageBis(u.offenBis) <= 1) out.push({ name: z.p.name, t: tageBis(u.offenBis), art: 'angebrochen', datum: u.offenBis });
  }
  return out.sort((a, b) => a.t - b.t);
}
const warnText = (w) => `${w.name} (${w.art}): ${pilleText(w.t, w.datum)}`;
const symbolFuer = (p) => ico(KATEGORIE_ICON[p.kategorie] || 'glas');

// ---- Ansichten --------------------------------------------------------
let filterBestand = 'alle', blitzId = null;

function zeige(name) {
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'v-' + name; });
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('aktiv', t.dataset.view === name));
  document.querySelector('.tabs').hidden = !gruppe;
  $('btn-gruppe').hidden = !gruppe;
  $('gruppe-kurz').textContent = gruppe ? 'Gruppe ' + gruppe : 'Gruppe';
  $('gruppe-punkt').className = 'punkt' + (gruppe ? ' g' + gruppe : '');
  $('gruppe-name').textContent = gruppe ? 'Speisekammer' : 'Keine Gruppe gewählt';
  renderAlles();
  window.scrollTo(0, 0);
}

function renderAlles() {
  if (!gruppe) return;
  renderBestand(); renderEntnahme(); renderVerlauf(); renderMehr(); renderVorschlaege();
  const w = warnungen();
  $('punkt-warn').hidden = !w.length;
  $('punkt-warn').textContent = w.length;
}

// Kurzer Haken im Knopf, danach erst weiter. Gespeichert ist da schon.
function haken(knopf, danach) {
  const F = window.Feinschliff;
  if (!F || !knopf || !knopf.isConnected) return danach();
  knopf.dataset.fertig = '1'; F.ring(knopf).haken(200);
  setTimeout(() => { delete knopf.dataset.fertig; danach(); }, 620);
}
const flug = (von, ziel, inhalt) => window.Feinschliff?.bogen(von, document.querySelector(`.tab[data-view=${ziel}]`), { inhalt: `<span class="flug">${inhalt}</span>` });

// Wie frisch ist die Kammer? Balken aus frisch, bald ab, abgelaufen oder heute, leer
function frischeHtml(alle) {
  if (!alle.length) return '';
  const n = (s) => alle.filter((z) => z.a.stufe === s).length;
  return `<div class="frische"><div class="f-balken" aria-hidden="true">${['gruen', 'gelb', 'rot', 'grau'].map((s) => [s, n(s)]).filter((x) => x[1]).map(([s, k]) => `<i class="${s}" style="flex-grow:${k}"></i>`).join('')}</div>
    <p><b>${n('gruen')} von ${alle.length}</b> ${alle.length === 1 ? 'Produkt' : 'Produkten'} gut haltbar${n('grau') ? `<span>${n('grau')} leer</span>` : ''}</p></div>`;
}
function renderBestand() {
  const q = norm($('suche-bestand').value);
  const alle = produktSicht().zeilen.map((z) => ({ ...z, a: ampel(z) }));
  const bald = alle.filter((z) => z.a.stufe === 'rot' || z.a.stufe === 'gelb');
  const leer = alle.filter((z) => z.bestand === 0 && !z.benutzt.length);
  $('chips-bestand').innerHTML = [['alle', 'Alle', alle.length], ['bald', 'Bald ab', bald.length], ['leer', 'Leer', leer.length]]
    .map(([k, t, n]) => `<button type="button" class="chip${filterBestand === k ? ' an' : ''}" data-filter="${k}" aria-pressed="${filterBestand === k}">${t}<span class="zaehler">${n}</span></button>`).join('');
  const quelle = filterBestand === 'bald' ? bald : filterBestand === 'leer' ? leer : alle;
  const liste = quelle.filter((z) => !q || norm(z.p.name).includes(q)).sort(nachAmpel);
  const w = warnungen();
  const band = w.length && filterBestand !== 'bald'
    ? `<button type="button" class="band${w.some((x) => x.t <= 1) ? '' : ' gelb'}" data-filter="bald">${ico('warn')}<span>${w.length} ${w.length === 1 ? 'Eintrag läuft' : 'Einträge laufen'} bald ab<small>${esc(w.slice(0, 3).map((x) => x.name).join(', '))}${w.length > 3 ? ` und ${w.length - 3} weitere` : ''}</small></span></button>`
    : filterBestand === 'alle' && !q && alle.length > leer.length ? `<div class="gut"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21"/><path d="M15 24.5l6.5 6.5L33.5 18" pathLength="1"/></svg><p><b>Alles frisch</b>${warntage() === 1 ? 'Bis morgen' : `In den nächsten ${warntage()} Tagen`} läuft nichts ab.</p></div>` : '';
  const karte = (z) => `<button type="button" class="produkt ${z.a.stufe}${z.bestand === 0 && !z.benutzt.length ? ' leer-bestand' : ''}" data-produkt="${esc(z.p.id)}">
      <span class="symbol">${symbolFuer(z.p)}</span>
      <span><span class="name">${esc(z.p.name)}</span><span class="meta"><span class="pille ${z.a.stufe}">${esc(z.a.pille)}</span>${z.benutzt.length ? `<span>${z.benutzt.length} in Benutzung</span>` : ''}</span></span>
      <span class="zahl">${z.bestand}</span></button>`;
  const nach = filterBestand === 'leer' && leer.length ? '<button type="button" class="ghost-breit" data-nachkauf style="margin:0 0 12px">Als Einkaufsliste teilen</button>' : '';
  const oben = band + (filterBestand === 'alle' && !q ? frischeHtml(alle) : '') + nach;
  const html = oben + (liste.length
    ? `<div class="liste">${liste.map(karte).join('')}</div>`
    : leerHinweis(q ? 'Nichts gefunden.' : filterBestand === 'bald' ? 'Hier läuft gerade nichts ab.' : filterBestand === 'leer' ? 'Nichts ist leer. Nachkaufen ist nicht nötig.' : 'Noch keine Produkte. Unter „Einkauf“ den ersten Bon eintragen.'));
  if (renderBestand.alt !== html || !$('bestand').firstChild) { $('bestand').innerHTML = html; renderBestand.alt = html; }   // unverändert stehen lassen, sonst läuft der Haken bei jedem Abgleich neu
}

function renderEntnahme() {
  const q = norm($('suche-entnahme').value);
  const liste = produktSicht().zeilen.filter((z) => z.bestand > 0 && (!q || norm(z.p.name).includes(q)))
    .map((z) => ({ ...z, a: ampel(z) })).sort(nachAmpel);
  $('entnahme-liste').innerHTML = liste.length
    ? `<div class="kacheln">${liste.map((z) => `<button type="button" class="kachel ${z.a.stufe}${blitzId === z.p.id ? ' blitz' : ''}" data-entnehmen="${esc(z.p.id)}">
        <span class="name">${esc(z.p.name)}</span>
        <span class="fuss"><span class="pille ${z.a.stufe}">${esc(z.a.kurz)}</span><span class="zahl">${z.bestand}</span></span></button>`).join('')}</div>`
    : leerHinweis(q ? 'Nichts gefunden.' : 'Die Kammer ist leer.');

  const u = produktSicht().benutzung.sort((a, b) => a.zeit - b.zeit);
  $('benutzung-titel').textContent = u.length ? `Gerade in Benutzung (${u.length})` : 'Gerade in Benutzung';
  $('benutzung').innerHTML = u.length
    ? `<div class="liste">${u.map((x) => {
        const p = doc.produkte[x.produktId];
        const stand = x.geoeffnet ? `angebrochen, offen bis ${deutsch(x.offenBis)}` : 'noch verschlossen';
        return `<div class="karte benutzt">
          <div><div class="name">${esc(p ? p.name : '?')}</div>
          <div class="meta">${esc(stand)} · seit ${fmtKurz(x.zeit)}${x.person ? ' · ' + esc(x.person) : ''}</div></div>
          <div class="aktionen">
            ${x.geoeffnet ? '' : `<button type="button" class="rand" data-geoeffnet="${x.id}">Geöffnet</button>`}
            <button type="button" class="${x.geoeffnet ? 'voll' : ''}" data-verbraucht="${x.id}">Verbraucht</button>
            <button type="button" class="link voll" data-zurueck="${x.id}">Zurück in die Kammer</button>
          </div></div>`;
      }).join('')}</div>`
    : leerHinweis('Gerade nichts angefangen.');
}

function tagName(ms) {
  const d = new Date(ms), h = new Date();
  const diff = Math.round((Date.UTC(h.getFullYear(), h.getMonth(), h.getDate()) - Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / TAG);
  if (diff === 0) return 'Heute';
  if (diff === 1) return 'Gestern';
  const jahr = d.getFullYear() === h.getFullYear() ? '' : d.getFullYear();
  return ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][d.getDay()] + ', ' + d.getDate() + '.' + (d.getMonth() + 1) + '.' + jahr;
}
const EREIGNIS_ICON = { eingang: 'plus', entnommen: 'raus', geoeffnet: 'offen', verbraucht: 'haken', korrektur: 'korr' };

function renderVerlauf() {
  const liste = berechne().gueltig.slice().sort((x, y) => y.zeit - x.zeit).slice(0, 300);
  const nameZu = (e) => {
    const pid = e.produktId || (e.ref && doc.ereignisse[e.ref] && doc.ereignisse[e.ref].produktId);
    return pid && doc.produkte[pid] ? doc.produkte[pid].name : '';
  };
  if (!liste.length) { $('verlauf').innerHTML = leerHinweis('Noch nichts eingetragen.'); return; }
  let html = '', letzter = '';
  for (const e of liste) {
    const tag = tagName(e.zeit);
    if (tag !== letzter) { html += `<div class="tag-kopf">${tag}</div>`; letzter = tag; }
    const name = nameZu(e);
    const text = {
      eingang: `Eingekauft: ${e.menge} × ${name}`,
      entnommen: `Rausgenommen: ${name}`,
      geoeffnet: `Angebrochen: ${name}`,
      verbraucht: `Verbraucht: ${name}`,
      korrektur: `Korrigiert: ${name} (${e.delta > 0 ? '+' : ''}${e.delta})`
    }[e.typ] || e.typ;
    const d = new Date(e.zeit);
    const zusatz = [`${pad(d.getHours())}:${pad(d.getMinutes())}`, e.typ === 'eingang' && e.mhd ? 'haltbar bis ' + deutsch(e.mhd) : '', e.person || ''].filter(Boolean).join(' · ');
    html += `<div class="ereignis" data-ereignis="${e.id}"><span class="symbol">${ico(EREIGNIS_ICON[e.typ] || 'leer')}</span>
      <span><div class="was">${esc(text)}</div><div class="wann">${esc(zusatz)}</div></span>
      <button type="button" class="link zurueck" data-rueck="${e.id}">Rückgängig</button></div>`;
  }
  $('verlauf').innerHTML = `<div class="liste">${html}</div>`;
}

function renderMehr() {
  const w = warnungen();
  $('warnungen').innerHTML = w.length
    ? `<div class="karte text">${w.map((x) => `<p>${esc(warnText(x))}</p>`).join('')}</div>`
    : '<div class="gut"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21"/><path d="M15 24.5l6.5 6.5L33.5 18" pathLength="1"/></svg><p><b>Alles frisch</b>Gerade gibt es keine Warnung.</p></div>';
  $('warntage').value = String(warntage());
  if (document.activeElement !== $('mein-name')) $('mein-name').value = localStorage.getItem('kammer.person') || '';
  $('neuigkeiten').innerHTML = `<p><strong>Alles auf einen Blick (29.12.2026):</strong> Oben zeigt ein Balken, wie viele Produkte noch gut haltbar sind. Läuft nichts ab, steht dort „Alles frisch“. Neues fliegt in die Kammer, Verbrauchtes in den Verlauf.</p><p><strong>Hintergrund (22.12.2026):</strong> Vorratsgläser schweben jetzt durch die App.</p><p><strong>Version 3 (22.12.2026):</strong> Du siehst beim Eintragen sofort, welches Datum geschätzt wird. Unter „Leer“ teilst du die Liste zum Nachkaufen. Beim Wechseln der Gruppe bleibt alles sauber getrennt. Der Kassenbon erkennt jetzt auch „Hähnchenbrust“ oder „Nutella“.</p>
    <p><strong>Version 2 (19.12.2026):</strong> Neue Gestaltung, Filter „Bald ab“ und „Leer“, Warnfrist einstellbar, Rückgängig im Verlauf, genauerer Abgleich.</p>
    <p><strong>Version 1:</strong> Gruppen 1 bis 3, Bestand mit Ablauf-Ampel, Rausnehmen, Angebrochen und Verbraucht, Kassenbon-Foto mit Prüfung, Sicherung, gemeinsamer Stand.</p>`;
}

function renderVorschlaege() {
  $('produkt-vorschlaege').innerHTML = Object.values(doc.produkte).filter((p) => !p.geloescht)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map((p) => `<option value="${esc(p.name)}"></option>`).join('');
}

// Alles, was leer ist, als Text zum Verschicken
async function nachkaufTeilen() {
  const namen = produktSicht().zeilen.filter((z) => z.bestand === 0 && !z.benutzt.length).map((z) => z.p.name).sort((a, b) => a.localeCompare(b, 'de'));
  const text = `Einkaufsliste Kammer\n${namen.map((n) => '• ' + n).join('\n')}`;
  try {
    if (navigator.share) return await navigator.share({ text });
    await navigator.clipboard.writeText(text); toast('Liste kopiert');
  } catch (e) { if (e.name !== 'AbortError') toast('Teilen ging nicht.'); }
}

// ---- Aktionen ---------------------------------------------------------
let toastTimerRef = null;
function toast(text, undo) {
  $('toast-text').textContent = text;
  $('toast-knopf').textContent = undo ? 'Rückgängig' : '';
  undoFn = undo || null;
  $('toast').hidden = false;
  clearTimeout(toastTimerRef);
  toastTimerRef = setTimeout(() => { $('toast').hidden = true; }, 6000);
}

function einbuchen(zeilen) {
  let n = 0;
  for (const z of zeilen) {
    const name = (z.name || '').trim();
    if (!name) continue;
    const p = produktFuerName(name);
    ereignis('eingang', { produktId: p.id, menge: Math.max(1, +z.menge || 1), mhd: z.mhd || '' });
    n++;
  }
  speichern();
  renderAlles();
  return n;
}

function rausnehmen(pid, anzahl, person) {
  if (person) localStorage.setItem('kammer.person', person);
  const ids = [];
  for (let i = 0; i < anzahl; i++) {
    const c = Object.values(berechne().chargen)
      .filter((x) => x.produktId === pid && x.rest > 0)
      .sort((x, y) => (x.mhd || '9999').localeCompare(y.mhd || '9999') || x.zeit - y.zeit)[0];
    if (!c) break;   // zuerst das, was als Erstes abläuft
    ids.push(ereignis('entnommen', { produktId: pid, chargeId: c.id, person }).id);
  }
  speichern();
  const zeigen = () => { blitzId = pid; renderAlles(); blitzId = null; };
  if (!ids.length) { schliesseBlatt(); zeigen(); toast('Nichts mehr im Bestand.'); return; }
  const name = doc.produkte[pid] ? doc.produkte[pid].name : '', g = gruppe;
  const knopf = $('btn-raus');
  haken(knopf, () => { if (knopf && knopf.isConnected) schliesseBlatt(); zeigen(); if (g !== gruppe) return;
  toast(`${ids.length} × ${name} rausgenommen`, () => { ids.forEach((id) => ereignis('storno', { ref: id })); speichern(); renderAlles(); }); });
}

function geoeffnet(id) {
  ereignis('geoeffnet', { ref: id });
  speichern(); renderAlles();
  toast('Angebrochen notiert. Die Haltbarkeit läuft ab jetzt.');
}
function verbraucht(id) {
  const e = ereignis('verbraucht', { ref: id });
  speichern(); renderAlles();
  toast('Als verbraucht notiert', () => { ereignis('storno', { ref: e.id }); speichern(); renderAlles(); });
}
function zurueckLegen(id) {
  ereignis('storno', { ref: id });
  speichern(); renderAlles();
  toast('Zurück in die Kammer gelegt');
}
function korrigiere(chargeId, delta, pid) {
  const c = berechne().chargen[chargeId];
  if (delta < 0 && (!c || c.rest <= 0)) return;
  ereignis('korrektur', { produktId: pid, chargeId, delta });
  speichern(); renderAlles();
  if (!c) return;
  // Schon Getipptes im Blatt (Name, Tage) beim Neuzeichnen behalten
  const merk = ['p-name', 'p-offen'].map((id) => [id, $(id) && $(id).value !== $(id).defaultValue ? $(id).value : null]);
  blattProdukt(pid);
  merk.forEach(([id, v]) => { if (v !== null && $(id)) $(id).value = v; });
}

// ---- Blatt (Dialog) ----------------------------------------------------
function oeffneBlatt(html) {
  $('blatt-inhalt').innerHTML = html;
  if (!$('blatt').open) $('blatt').showModal();
}
function schliesseBlatt() { if ($('blatt').open) $('blatt').close(); }

function blattEntnahme(pid) {
  const z = produktSicht().zeilen.find((x) => x.p.id === pid);
  if (!z || z.bestand <= 0) { toast('Nichts mehr im Bestand.'); return; }
  const person = localStorage.getItem('kammer.person') || '';
  oeffneBlatt(`<h2>${esc(z.p.name)}</h2>
    <p class="hint">Im Bestand: ${z.bestand}. Wie viele nimmst du raus?</p>
    <div class="stepper">
      <button type="button" data-step="-1" aria-label="weniger">−</button>
      <output id="anzahl" data-max="${z.bestand}" data-pid="${pid}">1</output>
      <button type="button" data-step="1" aria-label="mehr">+</button>
    </div>
    <label>Wer nimmt raus? (optional)<input id="person" type="text" value="${esc(person)}" placeholder="Name"></label>
    <button type="button" class="knopf" id="btn-raus" data-pid="${pid}">Rausnehmen</button>
    <button type="button" class="link" style="width:100%" data-schliessen>Abbrechen</button>`);
}

function blattProdukt(pid) {
  const p = doc.produkte[pid];
  if (!p) return;
  const z = produktSicht().zeilen.find((x) => x.p.id === pid);
  const chargen = z ? z.chargen.filter((c) => c.rest !== 0) : [];
  oeffneBlatt(`<h2>${esc(p.name)}</h2>
    <p class="hint">${esc(p.kategorie)} · Bestand ${z ? z.bestand : 0} · in Benutzung ${z ? z.benutzt.length : 0}</p>
    <h3>Im Bestand (mit „−1“ und „+1“ korrigieren)</h3>
    ${chargen.length ? chargen.map((c) => `<div class="charge">
        <span><strong>${c.rest} ×</strong><br><span class="klein">haltbar bis ${deutsch(c.mhd)} · eingetragen ${fmtKurz(c.zeit)}</span></span>
        <span class="paar">
          <button type="button" class="weich small" data-korr="${c.id}" data-delta="-1" data-pid="${pid}" aria-label="eins weniger">−1</button>
          <button type="button" class="weich small" data-korr="${c.id}" data-delta="1" data-pid="${pid}" aria-label="eins mehr">+1</button>
        </span></div>`).join('') : '<p class="hint">Nichts im Bestand.</p>'}
    <h3>Produkt</h3>
    <label>Name<input id="p-name" type="text" value="${esc(p.name)}"></label>
    <label>Haltbarkeit nach dem Öffnen (Tage)<input id="p-offen" type="number" min="1" value="${esc(p.oeffnungsTage || 7)}" inputmode="numeric"></label>
    <button type="button" class="knopf" id="btn-produkt-speichern" data-pid="${pid}">Speichern</button>
    <button type="button" class="knopf gefahr" id="btn-produkt-loeschen" data-pid="${pid}">Produkt löschen</button>
    <button type="button" class="link voll" style="width:100%" data-schliessen>Schließen</button>`);
}

// ---- Kassenbon und Datum per Foto (OCR im Gerät, Tesseract) -------------
let ocrGeladen = null;
function ladeOCR() {
  if (window.Tesseract) return Promise.resolve();
  if (!ocrGeladen) ocrGeladen = new Promise((ok, nein) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    s.onload = ok;
    s.onerror = () => { ocrGeladen = null; nein(new Error('Erkennung nicht geladen, Netz prüfen')); };
    document.head.append(s);
  });
  return ocrGeladen;
}
async function verkleinern(datei) {
  try {
    const bmp = await createImageBitmap(datei);
    const f = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    const g = c.getContext('2d');
    g.filter = 'grayscale(1) contrast(1.25)';
    g.drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  } catch (e) { return datei; }
}
async function liesText(datei, fortschritt) {
  await ladeOCR();
  datei = await verkleinern(datei);
  const w = await Tesseract.createWorker('deu', 1, {
    langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/deu/4.0.0_best_int',
    logger: (m) => { if (m.status === 'recognizing text' && fortschritt) fortschritt(Math.round(m.progress * 100)); }
  });
  try { const { data } = await w.recognize(datei); return data.text || ''; }
  finally { await w.terminate(); }
}

const STOPP = /summe|gesamt|total|zu zahlen|zahlung|\bbar\b|\bec\b|girocard|karte|visa|master|mwst|mehrwert|steuer|netto|brutto|rückgeld|rueckgeld|wechselgeld|rabatt|datum|\buhr|\btse\b|\b(?:kassen)?bon\b|kasse\b|\bbeleg\b|danke|willkommen|\btel\b|www|iban|\bust\b|ust-|filiale|pfand|eur\b|betrag|bezahlt|bonus|payback/i;
function bonZeilenErkennen(text) {
  const out = [];
  let vorher = '';
  for (const roh of text.split(/\r?\n/)) {
    const z = roh.trim();
    const m = z.match(/^(.*?)(?:^|\s+)(-?\d{1,4}[.,]\d{2})\s*(?:€|EUR)?\s*[A-Za-z]?\*?$/);
    if (!m) {
      vorher = /[A-Za-zÄÖÜäöüß]{3,}/.test(z) && !STOPP.test(z) ? z : '';
      continue;
    }
    const mengeM = z.match(/(?:^|\s)(\d{1,2})\s*[xX×]\s/);
    let name = m[1].replace(/^\d+\s*[xX×]\s*/, '').replace(/^\d{4,}\s+/, '').replace(/[*#]+/g, '').replace(/\s{2,}/g, ' ').trim();
    if (!/[A-Za-zÄÖÜäöüß]{3,}/.test(name) && vorher) name = vorher.replace(/[*#]+/g, '').trim();   // Name stand eine Zeile höher
    vorher = '';
    if (m[2][0] === '-') continue;   // Abzug, keine Ware
    name = name.replace(/\s+\d+([.,]\d+)?\s*(%|ml|cl|kg|l|g|stk)(\s.*)?$/i, '').trim();   // „Milch 3,5% 1l“ -> „Milch“
    if (!/[A-Za-zÄÖÜäöüß]{3,}/.test(name) || STOPP.test(name)) continue;
    name = name.slice(0, 40);
    const menge = mengeM ? Math.max(1, parseInt(mengeM[1], 10)) : 1;
    const gleich = out.find((r) => norm(r.name) === norm(name));
    if (gleich) gleich.menge += menge;
    else out.push({ name, menge });
  }
  return out;
}

function datumAusText(text) {
  const t = text.replace(/\s+/g, ' ');
  const re = /(\d{1,2})[.\/\-](\d{1,2})[.\/\-](\d{4}|\d{2})/g;
  const kandidaten = [];
  let m;
  while ((m = re.exec(t))) {
    const tag = +m[1], mon = +m[2];
    let jahr = +m[3];
    if (m[3].length === 2) jahr += 2000;
    if (tag < 1 || tag > 31 || mon < 1 || mon > 12) continue;
    const iso = `${jahr}-${pad(mon)}-${pad(tag)}`;
    const nah = /mhd|haltbar|verbrauch|bis|mindestens|best before|ablauf|exp/i.test(t.slice(Math.max(0, m.index - 25), m.index));
    kandidaten.push({ iso, nah });
  }
  const gut = kandidaten.find((k) => k.nah) || kandidaten[0];
  if (!gut) return null;
  const tage = tageBis(gut.iso);
  return tage >= -365 && tage <= 3650 ? gut.iso : null;
}

function zeigePruefung(html) {
  $('pruefung').hidden = false;
  $('pruefung').innerHTML = html;
}
function renderBonPruefung() {
  const an = bonEntwurf.filter((r) => r.an).length;
  zeigePruefung(`<h2 style="margin-top:0">Das habe ich erkannt</h2>
    <p class="hint">Willst du das alles eintragen? Prüf kurz Name, Menge und Haltbarkeit. Was nicht dazugehört, abwählen oder entfernen.</p>
    ${bonEntwurf.map((r, i) => `<div class="bon-zeile${r.an ? '' : ' aus'}">
      <input type="checkbox" data-bon-an="${i}" ${r.an ? 'checked' : ''} aria-label="übernehmen">
      <input type="text" data-bon-name="${i}" value="${esc(r.name)}" aria-label="Produktname">
      <input type="number" min="1" data-bon-menge="${i}" value="${r.menge}" inputmode="numeric" aria-label="Menge">
      <label class="mhd">Haltbar bis <input type="date" data-bon-mhd="${i}" value="${esc(r.mhd)}"></label>
      <button type="button" class="entfernen" data-bon-weg="${i}">Zeile entfernen</button>
    </div>`).join('')}
    <div class="leiste">
      <button type="button" id="bon-ok" ${an ? '' : 'disabled'}>${an} ${an === 1 ? 'Produkt' : 'Produkte'} eintragen</button>
      <button type="button" class="ghost" id="bon-abbruch">Abbrechen</button>
    </div>`);
}

// Zeigt nur den Bon der gewählten Gruppe; die anderen bleiben liegen
function bonZeigen() {
  const b = bons[gruppe];
  bonEntwurf = (b && b.zeilen) || [];
  if (!b) $('pruefung').hidden = true;
  else if (b.zeilen) renderBonPruefung();
  else zeigePruefung(`<p class="hint">${b.hinweis}</p>`);
}

// ---- Gemeinsamer Stand (Supabase) -------------------------------------
let abgleichTimer = null, laeuft = false;
function setSync(t) { const e = $('sync-status'); if (window.Feinschliff && e.offsetParent && e.textContent !== t) Feinschliff.textWechsel(e, t); else e.textContent = t; }
function planeAbgleich() { clearTimeout(abgleichTimer); abgleichTimer = setTimeout(abgleichen, 1500); }

function zusammenfuehren(a, b) {
  b = sauber(b);
  const out = { produkte: { ...(a.produkte || {}) }, ereignisse: { ...(a.ereignisse || {}) } };
  for (const [id, p] of Object.entries(b.produkte || {})) {
    const o = out.produkte[id];
    if (!o || (p.geaendert || 0) > (o.geaendert || 0)) out.produkte[id] = p;
  }
  for (const [id, e] of Object.entries(b.ereignisse || {})) if (!out.ereignisse[id]) out.ereignisse[id] = e;
  return out;
}

const gleicherStand = (a, b) => {
  const ke = (o) => Object.keys((o && o.ereignisse) || {});
  const kp = (o) => Object.entries((o && o.produkte) || {});
  if (ke(a).length !== ke(b).length || kp(a).length !== kp(b).length) return false;
  return kp(a).every(([id, p]) => ((b.produkte[id] || {}).geaendert || 0) === (p.geaendert || 0));
};

async function abgleichen() {
  if (!gruppe) return;
  if (laeuft) { planeAbgleich(); return; }
  if (!navigator.onLine) { setSync('Kein Netz. Gespeichert auf diesem Gerät.'); return; }
  laeuft = true;
  setSync('Gleiche ab …');
  const kopf = { apikey: SUPA.key, Authorization: 'Bearer ' + SUPA.key };
  const g = gruppe;   // wird während des Abgleichs die Gruppe gewechselt, darf nichts davon in die neue wandern
  const zeilenUrl = `${SUPA.url}/rest/v1/${SUPA.tabelle}?id=eq.gruppe-${g}`;
  try {
    // Bis zu 4 Versuche: schreibt ein anderes Gerät dazwischen, lesen wir neu und führen erneut zusammen.
    for (let versuch = 0; versuch < 4; versuch++) {
      const r = await fetch(zeilenUrl + '&select=data,updated_at', { headers: kopf, cache: 'no-store' });
      if (r.status === 404) throw Object.assign(new Error('fehlt'), { fehlt: true });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const zeile = (await r.json())[0];
      if (gruppe !== g) break;
      if (zeile && zeile.data) doc = zusammenfuehren(doc, zeile.data);
      localStorage.setItem(KEY(gruppe), JSON.stringify(doc));
      if (zeile && zeile.data && gleicherStand(doc, zeile.data)) break;   // nichts Neues zu schreiben
      const jetzt = new Date().toISOString();
      let ok;
      if (zeile) {
        const w = await fetch(zeilenUrl + '&updated_at=eq.' + encodeURIComponent(zeile.updated_at), {
          method: 'PATCH',
          headers: { ...kopf, 'Content-Type': 'application/json', Prefer: 'return=representation' },
          body: JSON.stringify({ data: doc, updated_at: jetzt })
        });
        if (!w.ok) throw new Error('HTTP ' + w.status);
        ok = (await w.json()).length > 0;   // leer = ein anderes Gerät war schneller
      } else {
        const w = await fetch(`${SUPA.url}/rest/v1/${SUPA.tabelle}?on_conflict=id`, {
          method: 'POST',
          headers: { ...kopf, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=representation' },
          body: JSON.stringify([{ id: 'gruppe-' + gruppe, data: doc, updated_at: jetzt }])
        });
        if (!w.ok) throw new Error('HTTP ' + w.status);
        ok = (await w.json()).length > 0;
      }
      if (ok) break;
      if (versuch === 3) throw new Error('gerade viel los, gleich nochmal');
    }
    if (gruppe !== g) return planeAbgleich();
    setSync('Gemeinsam abgeglichen um ' + uhrzeit());
    renderAlles();
  } catch (e) {
    if (gruppe !== g) return planeAbgleich();
    setSync(e.fehlt
      ? 'Der gemeinsame Stand ist noch nicht eingerichtet (siehe Hilfe). Bis dahin nur auf diesem Gerät.'
      : 'Abgleich nicht möglich (' + e.message + '). Gespeichert auf diesem Gerät.');
  } finally { laeuft = false; }
}

// ---- Sicherung ---------------------------------------------------------
function sichernDatei() {
  const blob = new Blob([JSON.stringify({ app: VERSION, gruppe, stand: new Date().toISOString(), ...doc }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `kammer-gruppe-${gruppe}-${heuteIso()}.json`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function wiederherstellen(datei) {
  try {
    const d = JSON.parse(await datei.text());
    if (!d.produkte || !d.ereignisse) throw new Error('Keine Kammer-Sicherung');
    doc = zusammenfuehren(doc, d);
    speichern(); renderAlles();
    toast('Sicherung eingespielt und mit dem Bestand zusammengeführt');
  } catch (e) { toast('Die Datei passt nicht zu dieser App.'); }
}

// ---- Erinnerung beim Öffnen (einmal am Tag) -----------------------------
// Eigener Service Worker statt „.ready“: das könnte beim ersten Öffnen den von Jarvis liefern
async function eigenerWorker() {
  const reg = await navigator.serviceWorker.register('sw.js');
  const w = reg.installing || reg.waiting;
  if (!reg.active && w) await new Promise((fertig) => w.addEventListener('statechange', () => { if (w.state === 'activated' || w.state === 'redundant') fertig(); }));
  return reg;
}
async function erinnerungAmTag() {
  const w = warnungen();
  if (!w.length || !('Notification' in window) || Notification.permission !== 'granted') return;
  const merker = 'kammer.erinnert.' + gruppe;
  if (localStorage.getItem(merker) === heuteIso()) return;
  localStorage.setItem(merker, heuteIso());
  try {
    const reg = await eigenerWorker();
    await reg.showNotification(`Kammer Gruppe ${gruppe}: ${w.length} ${w.length === 1 ? 'Eintrag läuft' : 'Einträge laufen'} bald ab`, {
      body: w.slice(0, 3).map((x) => x.name).join(', '), tag: 'kammer-ablauf', data: { url: './' }
    });
  } catch (e) { /* ohne Service Worker kein Hinweis, die Warnungen stehen trotzdem im Mehr-Bereich */ }
}

// ---- Ereignisse verdrahten ---------------------------------------------
function symboleSetzen() {
  const tabs = ['glas', 'raus', 'tasche', 'uhr', 'mehr'];
  document.querySelectorAll('.tab .ico').forEach((el, i) => { el.innerHTML = ico(tabs[i]); });
  $('ico-bon').innerHTML = ico('kamera'); $('ico-mhd').innerHTML = ico('kamera');
  $('logo').innerHTML = ico('glas');
  document.querySelectorAll('.suche').forEach((el) => el.insertAdjacentHTML('afterbegin', ico('suche')));
}

function eintragRueckgaengig(id) {
  const e = doc.ereignisse[id];
  if (!e) return;
  const was = { eingang: 'Diesen Einkauf', entnommen: 'Diese Entnahme', geoeffnet: 'Diese Öffnung', verbraucht: 'Diesen Verbrauch', korrektur: 'Diese Korrektur' }[e.typ] || 'Diesen Eintrag';
  if (e.typ === 'eingang' && !confirm(`${was} wirklich rückgängig machen? Der Bestand sinkt um ${e.menge}.`)) return;
  ereignis('storno', { ref: id });
  speichern(); renderAlles();
  toast(was + ' rückgängig gemacht.');
}

function verdrahte() {
  symboleSetzen();
  $('verlauf').addEventListener('click', (e) => { const b = e.target.closest('[data-rueck]'); if (b) eintragRueckgaengig(b.dataset.rueck); });
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => zeige(t.dataset.view)));
  $('btn-gruppe').addEventListener('click', () => zeige('gruppe'));
  document.querySelectorAll('.gruppe').forEach((b) => b.addEventListener('click', () => {
    gruppe = b.dataset.gruppe;
    localStorage.setItem('kammer.gruppe', gruppe);
    undoFn = null; $('toast').hidden = true;   // „Rückgängig“ gehört noch zur alten Gruppe
    doc = ladeDoc();
    zeige('kammer');
    bonZeigen();
    abgleichen();
    erinnerungAmTag();
  }));

  $('suche-bestand').addEventListener('input', renderBestand);
  $('suche-entnahme').addEventListener('input', renderEntnahme);

  const filtern = (e) => {
    const f = e.target.closest('[data-filter]');
    if (f) { filterBestand = f.dataset.filter; renderBestand(); return true; }
    return false;
  };
  $('chips-bestand').addEventListener('click', filtern);
  $('bestand').addEventListener('click', (e) => {
    if (filtern(e)) return;
    if (e.target.closest('[data-nachkauf]')) return nachkaufTeilen();
    const b = e.target.closest('[data-produkt]'); if (b) blattProdukt(b.dataset.produkt);
  });
  $('warntage').addEventListener('change', () => { localStorage.setItem('kammer.warntage', $('warntage').value); renderAlles(); });
  $('mein-name').addEventListener('input', () => localStorage.setItem('kammer.person', $('mein-name').value.trim()));
  $('entnahme-liste').addEventListener('click', (e) => {
    const b = e.target.closest('[data-entnehmen]'); if (b) blattEntnahme(b.dataset.entnehmen);
  });
  $('benutzung').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.geoeffnet) geoeffnet(t.dataset.geoeffnet);
    else if (t.dataset.verbraucht) { flug(t, 'verlauf', '✓'); verbraucht(t.dataset.verbraucht); }
    else if (t.dataset.zurueck) zurueckLegen(t.dataset.zurueck);
  });

  $('blatt').addEventListener('click', (e) => { if (e.target === $('blatt')) schliesseBlatt(); });
  $('blatt-inhalt').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.schliessen !== undefined) { schliesseBlatt(); return; }
    if (t.dataset.step) {
      const out = $('anzahl'); if (!out) return;
      const max = +out.dataset.max || 1;
      out.textContent = Math.min(max, Math.max(1, (+out.textContent) + (+t.dataset.step)));
      return;
    }
    if (t.dataset.fertig) return;   // Häkchen läuft noch, nicht doppelt buchen
    if (t.id === 'btn-raus') {
      rausnehmen(t.dataset.pid, +$('anzahl').textContent, $('person').value.trim());
      return;
    }
    if (t.dataset.korr) { korrigiere(t.dataset.korr, +t.dataset.delta, t.dataset.pid); return; }
    if (t.id === 'btn-produkt-speichern') {
      const p = doc.produkte[t.dataset.pid];
      const name = $('p-name').value.trim();
      if (!p || !name) return;
      p.name = name;
      p.oeffnungsTage = Math.max(1, parseInt($('p-offen').value, 10) || 7);
      p.geaendert = Date.now();
      speichern();
      haken(t, () => { if (t.isConnected) schliesseBlatt(); renderAlles(); toast('Produkt gespeichert'); });
      return;
    }
    if (t.id === 'btn-produkt-loeschen') {
      const p = doc.produkte[t.dataset.pid];
      if (!p) return;
      if (!confirm(`„${p.name}“ aus der Liste nehmen? Der Verlauf bleibt erhalten.`)) return;
      p.geloescht = true; p.geaendert = Date.now();
      speichern(); schliesseBlatt(); renderAlles();
      toast('Produkt entfernt');
    }
  });

  // Einkauf von Hand
  const schaetzung = () => {
    const name = $('hand-name').value.trim();
    $('hand-schaetzung').textContent = name && !$('hand-mhd').value ? `Ohne Datum wird geschätzt: haltbar bis ${deutsch(addTageIso(heuteIso(), richtwert(name).mhdTage))} (${richtwert(name).kategorie})` : '';
  };
  ['hand-name', 'hand-mhd'].forEach((id) => $(id).addEventListener('input', schaetzung));
  $('form-hand').addEventListener('reset', () => { $('hand-schaetzung').textContent = ''; });
  $('form-hand').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('hand-name').value.trim();
    if (!name) return;
    const menge = Math.max(1, parseInt($('hand-menge').value, 10) || 1);
    const geschaetzt = !$('hand-mhd').value;
    const mhd = $('hand-mhd').value || addTageIso(heuteIso(), richtwert(name).mhdTage);
    flug(e.target.querySelector('[type=submit]'), 'kammer', '+' + menge);
    const n = einbuchen([{ name, menge, mhd }]);
    toast(`${n} eingetragen${geschaetzt ? ' (Haltbarkeit geschätzt bis ' + deutsch(mhd) + ')' : ''}`);
    e.target.reset();
    $('hand-menge').value = '1';
  });
  $('foto-mhd').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    toast('Lese das Datum …');
    try {
      const iso = datumAusText(await liesText(f));
      if (iso) { $('hand-mhd').value = iso; schaetzung(); toast('Haltbar bis ' + deutsch(iso) + ' übernommen'); }
      else toast('Kein Datum erkannt. Bitte von Hand eintragen.');
    } catch (err) { toast(err.message); }
  });

  // Kassenbon
  $('foto-bon').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    const g = gruppe;   // der Bon gehört zu dieser Gruppe, auch wenn beim Lesen gewechselt wird
    const bon = bons[g] = { hinweis: 'Ich lese den Bon … <span id="ocr-stand">0</span> %' };
    bonZeigen();
    const fertig = () => { if (bons[g] === bon && gruppe === g) bonZeigen(); };
    try {
      const text = await liesText(f, (p) => { const el = $('ocr-stand'); if (el && bons[gruppe] === bon) el.textContent = p; });
      const zeilen = bonZeilenErkennen(text);
      if (!zeilen.length) bon.hinweis = 'Ich habe auf dem Bon keine Produkte gefunden. Bitte von Hand eintragen oder ein schärferes Foto machen.';
      else bon.zeilen = zeilen.map((z) => ({ ...z, mhd: addTageIso(heuteIso(), richtwert(z.name).mhdTage), an: true }));
    } catch (err) {
      bon.hinweis = `Der Bon konnte nicht gelesen werden (${esc(err.message)}). Bitte von Hand eintragen.`;
    }
    fertig();
  });
  $('pruefung').addEventListener('change', (e) => {
    const t = e.target;
    const i = t.dataset.bonAn ?? t.dataset.bonName ?? t.dataset.bonMenge ?? t.dataset.bonMhd;
    if (i === undefined || !bonEntwurf[+i]) return;
    const r = bonEntwurf[+i];
    if (t.dataset.bonAn !== undefined) { r.an = t.checked; renderBonPruefung(); }
    if (t.dataset.bonName !== undefined) r.name = t.value;
    if (t.dataset.bonMenge !== undefined) r.menge = Math.max(1, parseInt(t.value, 10) || 1);
    if (t.dataset.bonMhd !== undefined) r.mhd = t.value;
  });
  $('pruefung').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'bon-ok') {
      const ausgewaehlt = bonEntwurf.filter((r) => r.an && (r.name || '').trim());
      if (ausgewaehlt.length) flug(t, 'kammer', '+' + ausgewaehlt.length);
      const n = einbuchen(ausgewaehlt);
      delete bons[gruppe]; bonZeigen();
      toast(`${n} ${n === 1 ? 'Produkt' : 'Produkte'} eingetragen`);
      return;
    }
    if (t.id === 'bon-abbruch') { delete bons[gruppe]; bonZeigen(); }
  });
  // Zeile entfernen
  $('pruefung').addEventListener('click', (e) => {
    const t = e.target.closest('[data-bon-weg]'); if (!t) return;
    bonEntwurf.splice(+t.dataset.bonWeg, 1);
    if (!bonEntwurf.length) delete bons[gruppe];
    bonZeigen();
  });

  // Mehr
  $('btn-sync').addEventListener('click', abgleichen);
  $('btn-export').addEventListener('click', sichernDatei);
  $('btn-import').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) wiederherstellen(f); });
  $('toast-knopf').addEventListener('click', () => { if (undoFn) { const f = undoFn; undoFn = null; f(); } $('toast').hidden = true; });
}

// ---- Start -------------------------------------------------------------
function starte() {
  verdrahte();
  if (gruppe) {
    doc = ladeDoc();
    zeige('kammer');
    abgleichen();
    erinnerungAmTag();
  } else {
    zeige('gruppe');
  }
  setInterval(() => { if (document.visibilityState === 'visible' && gruppe) abgleichen(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && gruppe) abgleichen(); });
  window.addEventListener('online', () => { if (gruppe) abgleichen(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', starte); else starte();
})();
