(() => {
'use strict';

// Kammer: Speisekammer einer Gruppe. Jede Bewegung ist ein Ereignis (Einkauf, Rausnehmen, Öffnen, Verbrauch,
// Korrektur, Rückgängig). Der Bestand wird daraus berechnet. So lassen sich Geräte ohne Konflikt zusammenführen.
const VERSION = 'kammer-v1';
const SUPA = {
  url: 'https://oyesontlhecbtqshhgtk.supabase.co',
  key: 'sb_publishable_18GRmrCwrUodSpv_-oZXGQ_VgpPFkkk',   // öffentlicher Schlüssel, gleiche Datenbank wie Lager
  tabelle: 'kammer_bestand'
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
  [/milch|sahne|schmand|kefir/i, 'Milchprodukt', 10, 3],
  [/joghurt|quark|skyr|pudding/i, 'Milchprodukt', 14, 3],
  [/käse|kaese|gouda|mozzarella|emmentaler/i, 'Käse', 30, 7],
  [/butter|margarine/i, 'Fett', 60, 30],
  [/eier/i, 'Eier', 28, 7],
  [/brot|brötchen|broetchen|toast|baguette|semmel/i, 'Brot', 5, 3],
  [/hack|fleisch|hähnchen|haehnchen|huhn|schnitzel|lachs|fisch|geflügel|gefluegel/i, 'Fleisch/Fisch', 2, 2],
  [/wurst|schinken|aufschnitt|salami/i, 'Wurst', 7, 3],
  [/salat|obst|apfel|banane|birne|orange|gemüse|gemuese|tomate|gurke|paprika|möhre|moehre|karotte|kartoffel|zwiebel|zitrone/i, 'Obst/Gemüse', 7, 3],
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

// ---- Zustand und Speicher ---------------------------------------------
const GRUPPEN = ['1', '2', '3'];
let gruppe = localStorage.getItem('kammer.gruppe');
if (!GRUPPEN.includes(gruppe)) gruppe = null;
let doc = { produkte: {}, ereignisse: {} };
let bonEntwurf = [];
let undoFn = null;
const KEY = (g) => 'kammer.v1.g' + g;

function ladeDoc() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY(gruppe)));
    return d && d.produkte && d.ereignisse ? d : { produkte: {}, ereignisse: {} };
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
  return Object.values(doc.produkte).find((p) => !p.geloescht && norm(p.name) === n) || null;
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
  const entnahmen = gueltig.filter((e) => e.typ === 'entnommen');
  for (const e of entnahmen) if (chargen[e.chargeId]) chargen[e.chargeId].rest -= 1;
  const verbraucht = new Set(gueltig.filter((e) => e.typ === 'verbraucht').map((e) => e.ref));
  const geoeffnetAm = {};
  for (const e of gueltig) if (e.typ === 'geoeffnet') geoeffnetAm[e.ref] = e.zeit;
  const benutzung = entnahmen.filter((e) => !verbraucht.has(e.id)).map((e) => {
    const p = doc.produkte[e.produktId];
    const g = geoeffnetAm[e.id] || null;
    return { id: e.id, produktId: e.produktId, zeit: e.zeit, geoeffnet: g,
      offenBis: g ? addTageIso(isoVon(new Date(g)), (p && p.oeffnungsTage) || 7) : null, person: e.person || '' };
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

// Ampel: rot = heute/morgen oder abgelaufen, gelb = bis 3 Tage, grün = genug Zeit, grau = leer
function ampel(z) {
  const tage = [];
  for (const c of z.chargen) if (c.rest > 0 && c.mhd) tage.push(tageBis(c.mhd));
  for (const u of z.benutzt) if (u.offenBis) tage.push(tageBis(u.offenBis));
  if (!tage.length) return z.bestand > 0 ? { stufe: 'gruen', text: 'kein Ablaufdatum' } : { stufe: 'grau', text: 'leer' };
  const t = Math.min(...tage);
  let text;
  if (t < 0) text = `seit ${-t} ${-t === 1 ? 'Tag' : 'Tagen'} abgelaufen`;
  else if (t === 0) text = 'läuft heute ab';
  else if (t === 1) text = 'läuft morgen ab';
  else text = `läuft in ${t} Tagen ab`;
  const stufe = t <= 1 ? 'rot' : t <= 3 ? 'gelb' : 'gruen';
  return { stufe, text, tage: t };
}
const RANG = { rot: 0, gelb: 1, gruen: 2, grau: 3 };

function warnungen() {
  const out = [];
  for (const z of produktSicht().zeilen) {
    for (const c of z.chargen) if (c.rest > 0 && c.mhd && tageBis(c.mhd) <= 3) out.push({ name: z.p.name, t: tageBis(c.mhd), art: 'verschlossen', datum: c.mhd });
    for (const u of z.benutzt) if (u.offenBis && tageBis(u.offenBis) <= 1) out.push({ name: z.p.name, t: tageBis(u.offenBis), art: 'angebrochen', datum: u.offenBis });
  }
  return out.sort((a, b) => a.t - b.t);
}
function warnText(w) {
  const wann = w.t < 0 ? `seit ${-w.t} ${-w.t === 1 ? 'Tag' : 'Tagen'} abgelaufen` : w.t === 0 ? 'läuft heute ab' : w.t === 1 ? 'läuft morgen ab' : `läuft in ${w.t} Tagen ab`;
  return `${w.name} (${w.art}): ${wann}`;
}

// ---- Ansichten --------------------------------------------------------
function zeige(name) {
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'v-' + name; });
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('aktiv', t.dataset.view === name));
  document.querySelector('.tabs').hidden = !gruppe;
  $('gruppe-name').textContent = gruppe ? `Gruppe ${gruppe}` : 'Keine Gruppe gewählt';
  renderAlles();
  window.scrollTo(0, 0);
}

function renderAlles() {
  if (!gruppe) return;
  renderBestand(); renderEntnahme(); renderVerlauf(); renderMehr(); renderVorschlaege();
}

function renderBestand() {
  const q = norm($('suche-bestand').value);
  const nurWarn = $('nur-warn').checked;
  const w = warnungen();
  let liste = produktSicht().zeilen.map((z) => ({ ...z, a: ampel(z) }))
    .filter((z) => !q || norm(z.p.name).includes(q));
  if (nurWarn) liste = liste.filter((z) => z.a.stufe === 'rot' || z.a.stufe === 'gelb');
  liste.sort((x, y) => RANG[x.a.stufe] - RANG[y.a.stufe] || x.p.name.localeCompare(y.p.name, 'de'));
  const banner = w.length ? `<div class="karte" style="border-left:6px solid var(--rot);margin-top:0">
      <strong>${w.length} ${w.length === 1 ? 'Eintrag läuft' : 'Einträge laufen'} bald ab</strong>
      <p class="hint" style="margin:4px 0 0">${w.slice(0, 4).map((x) => esc(warnText(x))).join('<br>')}</p></div>` : '';
  const karten = liste.map((z) => `<button type="button" class="zeilenkarte ampel-${z.a.stufe}" data-produkt="${z.p.id}">
      <span><span class="name">${esc(z.p.name)}</span><br>
      <span class="klein">${esc(z.p.kategorie)} · ${esc(z.a.text)}${z.benutzt.length ? ' · ' + z.benutzt.length + ' angebrochen' : ''}</span></span>
      <span class="zahl">${z.bestand}</span></button>`).join('');
  $('bestand').innerHTML = banner + (liste.length
    ? `<div class="liste">${karten}</div>`
    : `<p class="leer">${q || nurWarn ? 'Nichts gefunden.' : 'Noch keine Produkte. Unter „Einkauf“ den ersten Bon eintragen.'}</p>`);
}

function renderEntnahme() {
  const q = norm($('suche-entnahme').value);
  const liste = produktSicht().zeilen.filter((z) => z.bestand > 0 && (!q || norm(z.p.name).includes(q)))
    .map((z) => ({ ...z, a: ampel(z) }))
    .sort((x, y) => RANG[x.a.stufe] - RANG[y.a.stufe] || x.p.name.localeCompare(y.p.name, 'de'));
  $('entnahme-liste').innerHTML = liste.length
    ? `<div class="liste">${liste.map((z) => `<button type="button" class="zeilenkarte ampel-${z.a.stufe}" data-entnehmen="${z.p.id}">
        <span><span class="name">${esc(z.p.name)}</span><br><span class="klein">${esc(z.a.text)}</span></span>
        <span class="zahl">${z.bestand}</span></button>`).join('')}</div>`
    : `<p class="leer">${q ? 'Nichts gefunden.' : 'Die Kammer ist leer.'}</p>`;

  const u = produktSicht().benutzung.sort((a, b) => a.zeit - b.zeit);
  $('benutzung').innerHTML = u.length
    ? `<div class="liste">${u.map((x) => {
        const p = doc.produkte[x.produktId];
        const offen = x.geoeffnet ? `angebrochen, offen bis ${deutsch(x.offenBis)} · ` : '';
        return `<div class="karte" style="margin:0">
          <div class="name" style="font-weight:600">${esc(p ? p.name : '?')}</div>
          <div class="klein" style="font-size:13px;color:var(--grau)">${esc(offen)}seit ${fmtKurz(x.zeit)}${x.person ? ' · ' + esc(x.person) : ''}</div>
          <div class="zeilen-aktionen">
            ${x.geoeffnet ? '' : `<button type="button" class="ghost" data-geoeffnet="${x.id}">Geöffnet</button>`}
            <button type="button" data-verbraucht="${x.id}">Verbraucht</button>
            <button type="button" class="ghost" data-zurueck="${x.id}">Zurück in die Kammer</button>
          </div></div>`;
      }).join('')}</div>`
    : '<p class="leer">Gerade nichts angebrochen.</p>';
}

function renderVerlauf() {
  const b = berechne();
  const liste = b.gueltig.slice().sort((x, y) => y.zeit - x.zeit).slice(0, 300);
  const nameZu = (e) => {
    const pid = e.produktId || (e.ref && doc.ereignisse[e.ref] && doc.ereignisse[e.ref].produktId);
    return pid && doc.produkte[pid] ? doc.produkte[pid].name : '';
  };
  $('verlauf').innerHTML = liste.length
    ? `<div class="liste">${liste.map((e) => {
        const name = nameZu(e);
        const text = {
          eingang: `Eingekauft: ${e.menge} × ${name}${e.mhd ? ' (haltbar bis ' + deutsch(e.mhd) + ')' : ''}`,
          entnommen: `Rausgenommen: ${name}`,
          geoeffnet: `Angebrochen: ${name}`,
          verbraucht: `Verbraucht: ${name}`,
          korrektur: `Korrigiert: ${name} (${e.delta > 0 ? '+' : ''}${e.delta})`
        }[e.typ] || e.typ;
        const person = e.person ? ' · ' + esc(e.person) : '';
        return `<div class="zeilenkarte" style="cursor:default"><span><span class="name">${esc(text)}</span><br>
          <span class="klein">${fmtKurz(e.zeit)}${person}</span></span></div>`;
      }).join('')}</div>`
    : '<p class="leer">Noch nichts eingetragen.</p>';
}

function renderMehr() {
  const w = warnungen();
  $('warnungen').innerHTML = w.length
    ? `<div class="karte text">${w.map((x) => `<p>${esc(warnText(x))}</p>`).join('')}</div>`
    : '<div class="karte"><p class="hint" style="margin:0">Alles im grünen Bereich.</p></div>';
  $('neuigkeiten').innerHTML = `<p><strong>Version 1 (19.12.2026):</strong> Erste Fassung. Gruppen 1 bis 3, Bestand mit Ablauf-Ampel, Rausnehmen, Angebrochen und Verbraucht, Kassenbon-Foto mit Prüfung, Verlauf, Sicherung und gemeinsamer Stand.</p>`;
}

function renderVorschlaege() {
  $('produkt-vorschlaege').innerHTML = Object.values(doc.produkte).filter((p) => !p.geloescht)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map((p) => `<option value="${esc(p.name)}"></option>`).join('');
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
  schliesseBlatt();
  renderAlles();
  if (!ids.length) { toast('Nichts mehr im Bestand.'); return; }
  const name = doc.produkte[pid] ? doc.produkte[pid].name : '';
  toast(`${ids.length} × ${name} rausgenommen`, () => { ids.forEach((id) => ereignis('storno', { ref: id })); speichern(); renderAlles(); });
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
  ereignis('korrektur', { produktId: pid, chargeId, delta });
  speichern(); renderAlles();
  if (c) blattProdukt(pid);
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
    <button type="button" class="ghost-breit" data-schliessen>Abbrechen</button>`);
}

function blattProdukt(pid) {
  const p = doc.produkte[pid];
  if (!p) return;
  const z = produktSicht().zeilen.find((x) => x.p.id === pid);
  const chargen = z ? z.chargen.filter((c) => c.rest !== 0) : [];
  oeffneBlatt(`<h2>${esc(p.name)}</h2>
    <p class="hint">${esc(p.kategorie)} · Bestand ${z ? z.bestand : 0} · angebrochen ${z ? z.benutzt.length : 0}</p>
    <h3>Im Bestand</h3>
    ${chargen.length ? chargen.map((c) => `<div class="zeilenkarte" style="cursor:default;margin-bottom:8px">
        <span><span class="name">${c.rest} ×</span><br><span class="klein">haltbar bis ${deutsch(c.mhd)} · eingetragen ${fmtKurz(c.zeit)}</span></span>
        <span class="zeilen-aktionen" style="margin:0">
          <button type="button" class="ghost small" data-korr="${c.id}" data-delta="-1" data-pid="${pid}">−1</button>
          <button type="button" class="ghost small" data-korr="${c.id}" data-delta="1" data-pid="${pid}">+1</button>
        </span></div>`).join('') : '<p class="hint">Nichts im Bestand.</p>'}
    <h3>Produkt</h3>
    <label>Name<input id="p-name" type="text" value="${esc(p.name)}"></label>
    <label>Haltbarkeit nach dem Öffnen (Tage)<input id="p-offen" type="number" min="1" value="${esc(p.oeffnungsTage || 7)}" inputmode="numeric"></label>
    <button type="button" class="knopf" id="btn-produkt-speichern" data-pid="${pid}">Speichern</button>
    <button type="button" class="knopf gefahr" id="btn-produkt-loeschen" data-pid="${pid}">Produkt löschen</button>
    <button type="button" class="ghost-breit" data-schliessen>Schließen</button>`);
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
async function liesText(datei, fortschritt) {
  await ladeOCR();
  const w = await Tesseract.createWorker('deu', 1, {
    langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/deu/4.0.0_best_int',
    logger: (m) => { if (m.status === 'recognizing text' && fortschritt) fortschritt(Math.round(m.progress * 100)); }
  });
  try { const { data } = await w.recognize(datei); return data.text || ''; }
  finally { await w.terminate(); }
}

const STOPP = /summe|gesamt|total|zu zahlen|zahlung|bar\b|\bec\b|girocard|karte|visa|master|mwst|mehrwert|steuer|netto|brutto|rückgeld|rueckgeld|wechselgeld|rabatt|datum|uhr|tse|bon\b|kasse|beleg|danke|willkommen|tel|www|iban|ust|filiale|pfand|eur\b|betrag|bezahlt|bonus|payback/i;
function bonZeilenErkennen(text) {
  const out = [];
  for (const roh of text.split(/\r?\n/)) {
    const z = roh.trim();
    const m = z.match(/^(.*?)\s+(-?\d{1,4}[.,]\d{2})\s*(?:€|EUR)?\s*[A-Za-z]?\*?$/);
    if (!m) continue;
    const mengeM = z.match(/(?:^|\s)(\d{1,2})\s*[xX×]\s/);
    let name = m[1].replace(/^\d+\s*[xX×]\s*/, '').replace(/^\d{4,}\s+/, '').replace(/[*#]+/g, '').replace(/\s{2,}/g, ' ').trim();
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
  zeigePruefung(`<h3>Das habe ich erkannt. Willst du das alles eintragen?</h3>
    <p class="hint">Prüf kurz Name, Menge und Haltbarkeit. Was nicht dazugehört, abwählen oder entfernen.</p>
    ${bonEntwurf.map((r, i) => `<div class="bon-zeile">
      <input type="checkbox" data-bon-an="${i}" ${r.an ? 'checked' : ''} aria-label="übernehmen">
      <input type="text" data-bon-name="${i}" value="${esc(r.name)}" aria-label="Produktname">
      <input type="number" min="1" data-bon-menge="${i}" value="${r.menge}" inputmode="numeric" aria-label="Menge">
      <label class="mhd">Haltbar bis <input type="date" data-bon-mhd="${i}" value="${esc(r.mhd)}"></label>
      <button type="button" class="entfernen" data-bon-weg="${i}">Zeile entfernen</button>
    </div>`).join('')}
    <div class="zeilen-aktionen">
      <button type="button" id="bon-ok" ${an ? '' : 'disabled'}>${an} ${an === 1 ? 'Produkt' : 'Produkte'} eintragen</button>
      <button type="button" class="ghost" id="bon-abbruch">Abbrechen</button>
    </div>`);
}

function renderVorschau(text) { zeigePruefung(`<p class="hint">${text}</p>`); }

// ---- Gemeinsamer Stand (Supabase) -------------------------------------
let abgleichTimer = null, laeuft = false;
function setSync(t) { $('sync-status').textContent = t; }
function planeAbgleich() { clearTimeout(abgleichTimer); abgleichTimer = setTimeout(abgleichen, 1500); }

function zusammenfuehren(a, b) {
  const out = { produkte: { ...(a.produkte || {}) }, ereignisse: { ...(a.ereignisse || {}) } };
  for (const [id, p] of Object.entries(b.produkte || {})) {
    const o = out.produkte[id];
    if (!o || (p.geaendert || 0) > (o.geaendert || 0)) out.produkte[id] = p;
  }
  for (const [id, e] of Object.entries(b.ereignisse || {})) if (!out.ereignisse[id]) out.ereignisse[id] = e;
  return out;
}

async function abgleichen() {
  if (!gruppe) return;
  if (laeuft) { planeAbgleich(); return; }
  if (!navigator.onLine) { setSync('Kein Netz. Gespeichert auf diesem Gerät.'); return; }
  laeuft = true;
  setSync('Gleiche ab …');
  const kopf = { apikey: SUPA.key, Authorization: 'Bearer ' + SUPA.key };
  try {
    const r = await fetch(`${SUPA.url}/rest/v1/${SUPA.tabelle}?id=eq.gruppe-${gruppe}&select=data`, { headers: kopf, cache: 'no-store' });
    if (r.status === 404) throw Object.assign(new Error('fehlt'), { fehlt: true });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const zeile = (await r.json())[0];
    if (zeile && zeile.data) {
      doc = zusammenfuehren(doc, zeile.data);
      localStorage.setItem(KEY(gruppe), JSON.stringify(doc));
    }
    const w = await fetch(`${SUPA.url}/rest/v1/${SUPA.tabelle}?on_conflict=id`, {
      method: 'POST',
      headers: { ...kopf, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([{ id: 'gruppe-' + gruppe, data: doc, updated_at: new Date().toISOString() }])
    });
    if (!w.ok) throw new Error('HTTP ' + w.status);
    setSync('Gemeinsam abgeglichen um ' + uhrzeit());
    renderAlles();
  } catch (e) {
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
async function erinnerungAmTag() {
  const w = warnungen();
  if (!w.length || !('Notification' in window) || Notification.permission !== 'granted') return;
  const merker = 'kammer.erinnert.' + gruppe;
  if (localStorage.getItem(merker) === heuteIso()) return;
  localStorage.setItem(merker, heuteIso());
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(`Kammer Gruppe ${gruppe}: ${w.length} ${w.length === 1 ? 'Eintrag läuft' : 'Einträge laufen'} bald ab`, {
      body: w.slice(0, 3).map((x) => x.name).join(', '), tag: 'kammer-ablauf', data: { url: './' }
    });
  } catch (e) { /* ohne Service Worker kein Hinweis, die Warnungen stehen trotzdem im Mehr-Bereich */ }
}

// ---- Ereignisse verdrahten ---------------------------------------------
function verdrahte() {
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => zeige(t.dataset.view)));
  $('btn-gruppe').addEventListener('click', () => zeige('gruppe'));
  document.querySelectorAll('.gruppe').forEach((b) => b.addEventListener('click', () => {
    gruppe = b.dataset.gruppe;
    localStorage.setItem('kammer.gruppe', gruppe);
    doc = ladeDoc();
    zeige('kammer');
    abgleichen();
    erinnerungAmTag();
  }));

  $('suche-bestand').addEventListener('input', renderBestand);
  $('nur-warn').addEventListener('change', renderBestand);
  $('suche-entnahme').addEventListener('input', renderEntnahme);

  $('bestand').addEventListener('click', (e) => {
    const b = e.target.closest('[data-produkt]'); if (b) blattProdukt(b.dataset.produkt);
  });
  $('entnahme-liste').addEventListener('click', (e) => {
    const b = e.target.closest('[data-entnehmen]'); if (b) blattEntnahme(b.dataset.entnehmen);
  });
  $('benutzung').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.geoeffnet) geoeffnet(t.dataset.geoeffnet);
    else if (t.dataset.verbraucht) verbraucht(t.dataset.verbraucht);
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
      speichern(); schliesseBlatt(); renderAlles();
      toast('Produkt gespeichert');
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
  $('form-hand').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('hand-name').value.trim();
    if (!name) return;
    const menge = Math.max(1, parseInt($('hand-menge').value, 10) || 1);
    const geschaetzt = !$('hand-mhd').value;
    const mhd = $('hand-mhd').value || addTageIso(heuteIso(), richtwert(name).mhdTage);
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
      if (iso) { $('hand-mhd').value = iso; toast('Haltbar bis ' + deutsch(iso) + ' übernommen'); }
      else toast('Kein Datum erkannt. Bitte von Hand eintragen.');
    } catch (err) { toast(err.message); }
  });

  // Kassenbon
  $('foto-bon').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    zeigePruefung(`<p class="hint">Ich lese den Bon … <span id="ocr-stand">0</span> %</p>`);
    try {
      const text = await liesText(f, (p) => { const el = $('ocr-stand'); if (el) el.textContent = p; });
      const zeilen = bonZeilenErkennen(text);
      if (!zeilen.length) { renderVorschau('Ich habe auf dem Bon keine Produkte gefunden. Bitte von Hand eintragen oder ein schärferes Foto machen.'); return; }
      bonEntwurf = zeilen.map((z) => ({ ...z, mhd: addTageIso(heuteIso(), richtwert(z.name).mhdTage), an: true }));
      renderBonPruefung();
    } catch (err) {
      renderVorschau(`Der Bon konnte nicht gelesen werden (${esc(err.message)}). Bitte von Hand eintragen.`);
    }
  });
  $('pruefung').addEventListener('change', (e) => {
    const t = e.target;
    const i = t.dataset.bonAn ?? t.dataset.bonName ?? t.dataset.bonMenge ?? t.dataset.bonMhd;
    if (i === undefined || !bonEntwurf[+i]) return;
    const r = bonEntwurf[+i];
    if (t.dataset.bonAn !== undefined) r.an = t.checked;
    if (t.dataset.bonName !== undefined) r.name = t.value;
    if (t.dataset.bonMenge !== undefined) r.menge = Math.max(1, parseInt(t.value, 10) || 1);
    if (t.dataset.bonMhd !== undefined) r.mhd = t.value;
  });
  $('pruefung').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'bon-ok') {
      const ausgewaehlt = bonEntwurf.filter((r) => r.an && (r.name || '').trim());
      const n = einbuchen(ausgewaehlt);
      bonEntwurf = [];
      $('pruefung').hidden = true;
      toast(`${n} ${n === 1 ? 'Produkt' : 'Produkte'} eingetragen`);
      return;
    }
    if (t.id === 'bon-abbruch') { bonEntwurf = []; $('pruefung').hidden = true; }
  });
  // Zeile entfernen
  $('pruefung').addEventListener('click', (e) => {
    const t = e.target.closest('[data-bon-weg]'); if (!t) return;
    bonEntwurf.splice(+t.dataset.bonWeg, 1);
    if (bonEntwurf.length) renderBonPruefung(); else { $('pruefung').hidden = true; }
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
