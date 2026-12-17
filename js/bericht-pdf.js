/*
 * Der Bericht für die Praxis als PDF-Datei (Fassung 42).
 *
 * Für alle, die ihrer Ärztin mehr mitbringen wollen als eine Textspalte: Seite
 * 1 ist ein Überblick mit Grafiken, danach die Mittel, die Mahlzeiten und
 * Auslöser, die übrigen Abschnitte des Berichts und jeder Tag als Tabelle.
 * Geteilt wird die Datei über das Teilen-Blatt (Mail, Nachricht, Dateien,
 * AirDrop) – erzeugt wird sie hier, auf dem Gerät, ohne Netz.
 *
 * Dieses Modul rechnet nichts Eigenes. Jede Zahl stammt aus derselben
 * Funktion wie im Textbericht (js/bericht.js, js/auswertung.js, js/kopf.js),
 * und jeder Satz, der etwas einordnet, steht wörtlich so im Textbericht:
 * Dessen Abschnitte werden hier eingelesen (berichtAbschnitte) und mit
 * Wortlaut gesetzt – mit Spielraum, Zufall und „keine Diagnose“. Neu sind
 * nur die Bilder: Balken je Tag, Anteile, eine Tabelle. Die Farben der
 * Stärke sind die des Verlaufs in der App (js/chart.js): 0 grün, 1–3, 4–6,
 * 7–10.
 *
 * Gezeichnet wird mit js/pdf.js. Unten auf jeder Seite steht klein, womit es
 * erstellt ist, dass es keine Diagnose ist, und die Seitenzahl.
 */
import { Pdf, A4 } from './pdf.js';
import { fmtDatum, tageDazwischen } from './datum.js';
import { fmtZahl, mehrzahl } from './text.js';
import {
  STAERKE_WORT, TAGESFRAGEN, ausloeserName, beschwerdeName, bristolName,
} from './daten.js';
import {
  beschwerdeUmstaende, gesamtZahlen, nachArt, nachTageszeit, verlaufReihe, zutatenVon,
} from './auswertung.js';
import { kopfZahlen } from './kopf.js';
import { aktivitaetName, aktivitaetenVon } from './aktivitaet.js';
import {
  arztBericht, eingenommeneMittel, mittelForm, mittelPaare, terminAbschnitt,
} from './bericht.js';

/* ---------- Farben ---------- */

/*
 * Der Akzent folgt dem Farbschema der App (css/styles.css), immer in der
 * hellen Fassung: Gedruckt wird auf Weiß, und ein dunkles Schema wäre auf
 * Papier ein Tintenfass. Die Vorgabe ist Rosa.
 */
const BP_PALETTEN = {
  rosa: { akzent: '#C42F6B', weich: '#FFDDEB', flaeche: '#FFF4F8', linie: '#F4CFDF', text: '#3A1227', leise: '#7A4A66' },
  lila: { akzent: '#8B3FD9', weich: '#ECDDFF', flaeche: '#F8F3FF', linie: '#E3D4FA', text: '#2C1448', leise: '#6E5092' },
  hell: { akzent: '#BC2C66', weich: '#FBE1EC', flaeche: '#F7F5F6', linie: '#DDD5DA', text: '#231B20', leise: '#625660' },
  salbei: { akzent: '#2E7D5B', weich: '#DDF1E7', flaeche: '#F3F9F5', linie: '#CFE6DA', text: '#1E3328', leise: '#4F6B5C' },
};

/** Die Palette zum gespeicherten Schema (s.theme) – unbekannt heißt Rosa. */
export function berichtPalette(thema) {
  if (thema === 'lila-hell' || thema === 'flieder') return BP_PALETTEN.lila;
  if (thema === 'hell') return BP_PALETTEN.hell;
  if (thema === 'salbei') return BP_PALETTEN.salbei;
  return BP_PALETTEN.rosa;
}

/* Die Ampel der hellen Schemas, wie im Verlauf der App. */
const BP_AMPEL = {
  ok: '#1A6E45', leicht: '#8A7A00', warn: '#C06A00', bad: '#B3261E', leer: '#D9D2D6', kopf: '#5B4B8A',
  weiss: '#FFFFFF', warnGrund: '#FBE9E7',
};

/** Die Farbe einer Stärke 0–10 – dieselben Stufen wie in js/chart.js. */
function bpStaerkeFarbe(wert) {
  if (wert <= 0) return BP_AMPEL.ok;
  if (wert >= 7) return BP_AMPEL.bad;
  if (wert >= 4) return BP_AMPEL.warn;
  return BP_AMPEL.leicht;
}

/* ---------- Satzspiegel ---------- */

const BP_M = 42;
const BP_IW = A4.b - 2 * BP_M;
const BP_OBEN = 50;
const BP_UNTEN = A4.h - 58;

/** Sätze, die nicht aus dem Textbericht kommen, stehen hier gesammelt. */
export const BERICHT_PDF_TITEL = 'Body Check – Bericht für die Praxis';
export const BERICHT_PDF_FUSS = 'erstellt mit Body Check · keine Diagnose – die Einordnung macht die Praxis';
const BP_LEER = 'In diesem Zeitraum wurde nichts eingetragen.';

/** „1.–14.12.2026“, „28.11.–4.12.2026“ – für die Fußzeile. */
export function berichtSpanneKurz(von, bis) {
  const [vj, vm, vt] = von.split('-').map(Number);
  const [bj, bm, bt] = bis.split('-').map(Number);
  if (vj === bj && vm === bm) return `${vt}.–${bt}.${bm}.${bj}`;
  if (vj === bj) return `${vt}.${vm}.–${bt}.${bm}.${bj}`;
  return `${vt}.${vm}.${vj}–${bt}.${bm}.${bj}`;
}

/** Dateiname – ohne Umlaute und Leerzeichen, damit ihn jedes System annimmt. */
export function berichtPdfName(von, bis) {
  return `body-check-bericht-${von}-bis-${bis}.pdf`;
}

/* ---------- Den Textbericht einlesen ---------- */

/**
 * Den Textbericht in seine Abschnitte zerlegen: Kopf (bis zur ersten
 * Leerzeile), Abschnitte (Überschrift ohne Einzug, darunter die Zeilen mit
 * Einzug) und den Schluss nach „---“.
 *
 * @returns {{kopf: string[], abschnitte: {titel: string, zeilen: string[]}[], schluss: string[]}}
 */
export function berichtAbschnitte(text) {
  const zeilen = String(text || '').split('\n');
  let i = 0;
  const kopf = [];
  while (i < zeilen.length && zeilen[i] !== '') kopf.push(zeilen[i++]);
  const abschnitte = [];
  let akt = null;
  let schluss = [];
  for (; i < zeilen.length; i++) {
    const z = zeilen[i];
    if (z === '---') { schluss = zeilen.slice(i + 1); break; }
    if (z && !z.startsWith(' ')) {
      akt = { titel: z, zeilen: [] };
      abschnitte.push(akt);
    } else if (akt) {
      akt.zeilen.push(z);
    }
  }
  abschnitte.forEach((a) => {
    while (a.zeilen.length && !a.zeilen[a.zeilen.length - 1].trim()) a.zeilen.pop();
  });
  return { kopf, abschnitte, schluss };
}

/* Wohin ein Abschnitt des Textberichts im PDF kommt. */
const BP_UEBERBLICK = [/^ÜBERSICHT$/, /^BESCHWERDEN NACH ART$/, /^BESCHWERDEN NACH TAGESZEIT$/];
const BP_OBEN_WORTLAUT = [/^(!! )?WARNZEICHEN/, /^(!! )?GEWICHT$/, /^IN KÜRZE$/, /^RICHTUNG$/];
const BP_MITTEL = [/^EINGENOMMENE MITTEL$/, /^HAT ES ETWAS BEWIRKT\?$/];
const BP_ESSEN = [
  /^AUFFÄLLIG IM ZEITRAUM/, /^ERST NACH DEM FENSTER/, /^IM ROHEN VERGLEICH/, /^NACH WIRKWEISE/,
  /^WIE LANGE NACH DEM ESSEN$/, /^WIRKUNG WECHSELT/, /^AUSLASSVERSUCH$/, /^STUFENPLAN/,
  /^PROVOKATIONSTESTS$/, /^SCHON GEPRÜFT$/,
];
// Die Notizen stehen vollständig in der Tagestabelle.
const BP_TABELLE = [/^NOTIZEN$/];
// Fassung 43: Termin und eigene Fragen stehen als eigener Kasten oben.
const BP_TERMIN = [/^TERMIN UND EIGENE FRAGEN$/];

const bpPasst = (muster, titel) => muster.some((m) => m.test(titel));

/* ---------- Die Zahlen ---------- */

/**
 * Alles, was das PDF zeigt, aus denselben Rechnungen wie der Textbericht.
 * Getrennt vom Zeichnen, damit es sich prüfen lässt.
 */
export function berichtPdfDaten(zustand, von, bis) {
  const eintraege = zustand.eintraege || [];
  const tage = zustand.tage || {};
  const imZeitraum = eintraege.filter((e) => e.am >= von && e.am <= bis);
  const tageImZeitraum = Object.fromEntries(Object.entries(tage).filter(([iso]) => iso >= von && iso <= bis));
  const text = arztBericht({ ...zustand, eintraege, tage }, von, bis);
  const teile = berichtAbschnitte(text);
  const leer = teile.abschnitte.length === 1 && teile.abschnitte[0].titel === BP_LEER;
  const z = gesamtZahlen(imZeitraum, tage, von, bis);
  const reihe = verlaufReihe(imZeitraum, von, bis, tage);
  const kz = kopfZahlen(imZeitraum, tageImZeitraum, bis);
  const blutungWorte = (TAGESFRAGEN.find((f) => f.id === 'blutung') || {}).worte || [];
  const blutung = Object.fromEntries(Object.entries(tageImZeitraum)
    .filter(([, t]) => t && Number(t.blutung) > 0).map(([iso, t]) => [iso, Number(t.blutung)]));
  const notierte = reihe.filter((t) => t.notiert);
  const stufen = [
    { id: 'frei', name: 'beschwerdefrei', farbe: BP_AMPEL.ok, n: notierte.filter((t) => t.wert === 0).length },
    { id: 'leicht', name: 'Stärke 1–3', farbe: BP_AMPEL.leicht, n: notierte.filter((t) => t.wert >= 1 && t.wert <= 3).length },
    { id: 'mittel', name: 'Stärke 4–6', farbe: BP_AMPEL.warn, n: notierte.filter((t) => t.wert >= 4 && t.wert <= 6).length },
    { id: 'stark', name: 'Stärke 7–10', farbe: BP_AMPEL.bad, n: notierte.filter((t) => t.wert >= 7).length },
  ];
  return {
    von,
    bis,
    tageGesamt: tageDazwischen(von, bis) + 1,
    seitTermin: (zustand.termine || []).includes(von),
    text,
    teile,
    leer,
    zahlen: z,
    reihe,
    stufen,
    kopf: kz,
    blutung,
    blutungWorte,
    arten: nachArt(imZeitraum).map((a) => ({ ...a, name: beschwerdeName(a.id) })),
    zeiten: nachTageszeit(imZeitraum),
    wobei: beschwerdeUmstaende(imZeitraum),
    mittel: eingenommeneMittel(imZeitraum).map((v) => ({ ...v, form: mittelForm(v.name, zustand, imZeitraum, bis) })),
    paare: mittelPaare({ ...zustand, eintraege }, bis),
    tageListe: bpTage(imZeitraum, tageImZeitraum, blutungWorte, zustand),
    termin: terminAbschnitt(zustand, bis),
  };
}

/** Die Tage mit Einträgen, aufsteigend, jeder mit seinen vier Spalten. */
function bpTage(imZeitraum, tageImZeitraum, blutungWorte, zustand) {
  const tageSet = new Set(imZeitraum.map((e) => e.am));
  Object.entries(tageImZeitraum).forEach(([iso, t]) => { if (t && Number(t.blutung) > 0) tageSet.add(iso); });
  const um = (e) => (e.um ? `${e.um} ` : '');
  return [...tageSet].sort().map((iso) => {
    const amTag = imZeitraum.filter((e) => e.am === iso)
      .sort((a, b) => String(a.um || '').localeCompare(String(b.um || '')));
    const essen = amTag.filter((e) => e.art === 'essen').map((e) => {
      const zutaten = zutatenVon(e).map((x) => ausloeserName(x.id, zustand.eigeneAusloeser)).join(', ');
      return { text: `${um(e)}${String(e.was || 'Mahlzeit').trim()}${zutaten ? ` (${zutaten})` : ''}` };
    });
    const beschwerden = amTag.filter((e) => e.art === 'beschwerde' || e.art === 'kopf').map((e) => {
      const st = Number(e.staerke) || 0;
      const was = e.art === 'kopf' ? 'Kopfschmerz'
        : ((e.arten || []).map(beschwerdeName).join(', ') || 'Beschwerden');
      return { text: `${um(e)}${was} – ${st}`, staerke: st, kopf: e.art === 'kopf' };
    });
    const mittel = amTag.filter((e) => e.art === 'medikament').map((e) => ({
      text: `${um(e)}${String(e.mittel || 'ohne Angabe').trim()}${e.dosis ? ` ${String(e.dosis).trim()}` : ''}`,
    }));
    const sonst = [];
    const bl = Number((tageImZeitraum[iso] || {}).blutung) || 0;
    if (bl > 0) sonst.push({ text: `Periode: ${blutungWorte[bl] || bl}`, periode: true });
    amTag.forEach((e) => {
      if (e.art === 'stuhl') sonst.push({ text: `${um(e)}Stuhlgang Typ ${e.form} (${bristolName(e.form, true)})` });
      if (e.art === 'aktivitaet') {
        const namen = aktivitaetenVon(e).map((id) => aktivitaetName(id, zustand.eigeneAktivitaeten)).join(', ');
        if (namen) sonst.push({ text: `${um(e)}${namen}` });
      }
      if (e.art === 'notiz' && String(e.text || '').trim()) sonst.push({ text: `${um(e)}${String(e.text).trim()}`, notiz: true });
    });
    return { iso, essen, beschwerden, mittel, sonst };
  });
}

/* ---------- Setzen ---------- */

class BpSatz {
  constructor(pdf, f) {
    this.pdf = pdf;
    this.f = f;
    this.y = BP_OBEN;
  }

  seite() {
    this.pdf.neueSeite();
    this.y = BP_OBEN;
  }

  /** Reicht der Platz nicht für h, geht es auf einer neuen Seite weiter. */
  platz(h) {
    if (this.y + h > BP_UNTEN) { this.seite(); return true; }
    return false;
  }

  /** Ein neuer Teil: auf einer neuen Seite, außer auf dieser ist noch mehr als die Hälfte frei. */
  neuerTeil() {
    if (this.y > BP_OBEN + (BP_UNTEN - BP_OBEN) * 0.5) this.seite();
    else if (this.y > BP_OBEN + 1) this.y += 14;
  }

  /** Große Überschrift eines Teils. */
  teil(text, unter = '') {
    this.platz(70);
    const p = this.pdf;
    p.rechteck(BP_M, this.y - 13, 4, 17, { fuellung: this.f.akzent, radius: 2 });
    p.text(BP_M + 11, this.y, text, { groesse: 15, fett: true, farbe: this.f.text });
    this.y += 13;
    if (unter) {
      p.umbrechen(unter, BP_IW - 11, 8.3).forEach((zl) => {
        p.text(BP_M + 11, this.y, zl, { groesse: 8.3, farbe: this.f.leise });
        this.y += 10.5;
      });
    }
    this.y += 9;
  }

  /** Kleine Überschrift innerhalb eines Teils. */
  ueberschrift(text, unter = '') {
    this.platz(46);
    if (this.y > BP_OBEN + 1) this.y += 6;
    const p = this.pdf;
    const w = p.text(BP_M, this.y, text, { groesse: 10.5, fett: true, farbe: this.f.text });
    if (unter && BP_M + w + 8 + p.breite(unter, 7.8) <= BP_M + BP_IW) {
      p.text(BP_M + w + 8, this.y, unter, { groesse: 7.8, farbe: this.f.leise });
      this.y += 13;
    } else if (unter) {
      this.y += 11;
      p.text(BP_M, this.y, p.kuerzen(unter, BP_IW, 7.8), { groesse: 7.8, farbe: this.f.leise });
      this.y += 12;
    } else {
      this.y += 13;
    }
  }

  /** Ein Absatz in Helvetica, umbrochen; gibt die Höhe zurück. */
  absatz(text, { x = BP_M, breite = BP_IW, groesse = 8.8, farbe = null, fett = false, kursiv = false, zeile = 11.4 } = {}) {
    const p = this.pdf;
    const zeilen = p.umbrechen(text, breite, groesse, fett);
    zeilen.forEach((zl) => {
      this.platz(zeile);
      p.text(x, this.y, zl, { groesse, fett, kursiv, farbe: farbe || this.f.text });
      this.y += zeile;
    });
    return zeilen.length * zeile;
  }
}

/* Ein Abschnitt aus dem Textbericht, mit Wortlaut. */

const BP_MONO = 7.9;
const BP_MONO_ZEILE = 9.9;

/** Hat der Abschnitt Spalten (mehrere Leerzeichen mitten in einer Zeile)? Dann Courier. */
function bpHatSpalten(zeilen) {
  return zeilen.some((z) => /\S {2,}\S/.test(z));
}

/**
 * Zeilen ohne Spalten zu Absätzen zusammenfügen, so wie der Textbericht sie
 * umbrochen hat: Die Fortsetzung einer Zeile steht zwei Zeichen tiefer
 * (berAbsatz, berZeileKuerzen, Spiegelstriche) oder – bei umbrochenen
 * Absätzen ohne Einzug dazu – auf gleicher Höhe hinter einer Zeile ohne
 * Satzende. Ein Spiegelstrich, eine Leerzeile oder ein anderer Einzug
 * beginnen einen neuen Absatz.
 */
function bpAbsaetze(zeilen) {
  const raus = [];
  let akt = null;
  zeilen.forEach((roh) => {
    if (!roh.trim()) { akt = null; raus.push({ leer: true }); return; }
    const einzug = roh.match(/^ */)[0].length;
    let text = roh.trim();
    const strich = text.startsWith('- ');
    if (strich) text = text.slice(2);
    let fort = false;
    if (akt && !strich) {
      if (akt.fort !== null) fort = einzug === akt.fort;
      else if (einzug === akt.einzug + 2) fort = true;
      else if (!akt.strich && einzug === akt.einzug && !/[.!?:)]$/.test(akt.text)) fort = true;
    }
    if (fort) {
      akt.fort = einzug;
      akt.text += ` ${text}`;
    } else {
      akt = { einzug, strich, text, fort: null };
      raus.push(akt);
    }
  });
  return raus;
}

function bpWortlaut(s, abschnitt, { titel = true, rahmen = null } = {}) {
  const p = s.pdf;
  const f = s.f;
  if (!abschnitt.zeilen.length && !titel) return;
  const warnung = abschnitt.titel.startsWith('!!');
  const name = abschnitt.titel.replace(/^!! /, '');
  const mono = bpHatSpalten(abschnitt.zeilen);
  const farbeText = warnung ? BP_AMPEL.bad : f.text;
  const rand = rahmen || (warnung ? BP_AMPEL.bad : null);
  // Höhe vorab, damit ein kurzer Abschnitt nicht über eine Seitengrenze reißt.
  const absaetze = mono ? null : bpAbsaetze(abschnitt.zeilen);
  const xText = BP_M + (rand ? 10 : 0);
  const breite = BP_IW - (rand ? 20 : 0);
  const hoehe = (titel ? 16 : 0) + (mono
    ? abschnitt.zeilen.length * BP_MONO_ZEILE
    : absaetze.reduce((h, a) => h + (a.leer ? 5 : p.umbrechen(a.text, breite - 12 - (a.einzug > 2 ? 12 : 0), 8.8).length * 11.4 + 2), 0));
  if (hoehe < (BP_UNTEN - BP_OBEN) * 0.6) s.platz(hoehe + (rand ? 18 : 6));
  else s.platz(60);
  const start = s.y;
  const seite = p.aktuell;
  if (rand) s.y += 12;
  if (titel) {
    p.rechteck(xText, s.y - 8.5, 2.5, 10, { fuellung: warnung ? BP_AMPEL.bad : f.akzent, radius: 1 });
    p.text(xText + 7, s.y, name, { groesse: 8.6, fett: true, farbe: warnung ? BP_AMPEL.bad : f.akzent });
    s.y += 14;
  }
  if (mono) {
    abschnitt.zeilen.forEach((zl) => {
      s.platz(BP_MONO_ZEILE);
      if (zl.trim()) p.text(xText, s.y, zl, { groesse: BP_MONO, mono: true, farbe: farbeText });
      s.y += BP_MONO_ZEILE;
    });
  } else {
    absaetze.forEach((a) => {
      if (a.leer) { s.y += 5; return; }
      const ein = xText + (a.einzug > 2 ? 12 : 0);
      if (a.strich) {
        s.platz(11.4);
        p.kreis(ein + 3, s.y - 3, 1.6, { fuellung: warnung ? BP_AMPEL.bad : f.akzent });
      }
      s.absatz(a.text, { x: ein + 10, breite: breite - (ein - xText) - 10, farbe: farbeText });
      s.y += 2;
    });
  }
  if (rand) {
    s.y -= 2;
    // Den Rahmen nur, wenn alles auf einer Seite blieb.
    if (p.aktuell === seite) p.rechteck(BP_M, start, BP_IW, s.y - start, { rand, linie: 0.9, radius: 6 });
  }
  s.y += 8;
}

/* ---------- Seite 1 ---------- */

function bpKopf(s, b, datum) {
  const p = s.pdf;
  const f = s.f;
  const h = 96;
  p.rechteck(0, 0, A4.b, h, { fuellung: f.weich });
  p.rechteck(0, 0, 8, h, { fuellung: f.akzent });
  p.ausschnitt(0, 0, A4.b, h, 0, () => {
    p.kreis(A4.b - 36, 12, 70, { fuellung: f.flaeche });
    p.kreis(A4.b - 112, 98, 34, { fuellung: f.flaeche });
  });
  p.text(BP_M, 40, BERICHT_PDF_TITEL, { groesse: 21, fett: true, farbe: f.text });
  p.text(BP_M, 60, `Zeitraum: ${fmtDatum(b.von, true)} bis ${fmtDatum(b.bis, true)} (${mehrzahl(b.tageGesamt, 'Tag', 'Tage')})`,
    { groesse: 10.5, farbe: f.text });
  const unter = [
    b.seitTermin ? 'Das ist die Zeit seit dem letzten Termin.' : '',
    `Erstellt am ${fmtDatum(bpIso(datum), true)} aus einem selbst geführten Tagebuch.`,
  ].filter(Boolean).join('  ·  ');
  p.text(BP_M, 78, unter, { groesse: 8.3, farbe: f.leise });
  s.y = h + 26;
}

function bpIso(d) {
  const zwei = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
}

function bpKacheln(s, b) {
  const p = s.pdf;
  const f = s.f;
  const z = b.zahlen;
  const k = [
    { wert: String(z.notierteTage), dazu: `von ${z.tage}`, n: 'Tage mit Eintragung' },
    { wert: String(z.tageMitBeschwerden), dazu: `(${Math.round(z.anteil * 100)} %)`, n: 'Tage mit Beschwerden', unter: 'Anteil der eingetragenen Tage' },
    { wert: fmtZahl(z.schnitt), dazu: 'von 10', n: 'Stärke im Mittel', unter: 'stärkste Beschwerde je Tag' },
    { wert: String(z.hoechster), dazu: 'von 10', n: 'Höchster Wert', unter: STAERKE_WORT[z.hoechster] || '', farbe: bpStaerkeFarbe(z.hoechster) },
    { wert: String(z.mahlzeiten), n: 'Mahlzeiten eingetragen' },
    { wert: String(z.medikamente), n: 'Medikamenteneinnahmen' },
  ];
  if (b.kopf.anzahl) k.push({ wert: String(b.kopf.tage), n: 'Kopfschmerztage', unter: 'getrennt gezählt', farbe: BP_AMPEL.kopf });
  const periode = Object.keys(b.blutung).length;
  if (periode) k.push({ wert: String(periode), n: 'Tage mit Periode', unter: 'als Tagesfrage eingetragen', farbe: f.akzent });
  const je = 4;
  const luecke = 8;
  const kb = (BP_IW - luecke * (je - 1)) / je;
  const kh = 54;
  for (let r = 0; r * je < k.length; r++) {
    s.platz(kh + 8);
    k.slice(r * je, r * je + je).forEach((x, i) => {
      const x0 = BP_M + i * (kb + luecke);
      p.rechteck(x0, s.y, kb, kh, { fuellung: f.flaeche, rand: f.linie, linie: 0.6, radius: 6 });
      p.rechteck(x0 + 9, s.y + 8, 16, 2.5, { fuellung: x.farbe || f.akzent, radius: 1.2 });
      const w = p.text(x0 + 9, s.y + 29, x.wert, { groesse: 17, fett: true, farbe: f.text });
      if (x.dazu) p.text(x0 + 9 + w + 3, s.y + 29, x.dazu, { groesse: 8, farbe: f.leise });
      p.text(x0 + 9, s.y + 41, p.kuerzen(x.n, kb - 16, 7.8, true), { groesse: 7.8, fett: true, farbe: f.text });
      if (x.unter) p.text(x0 + 9, s.y + 50, p.kuerzen(x.unter, kb - 16, 6.8), { groesse: 6.8, farbe: f.leise });
    });
    s.y += kh + 8;
  }
  s.y += 6;
}

/** Balken je Tag: die stärkste Beschwerde, gefärbt nach Stärke. */
function bpVerlauf(s, b) {
  const p = s.pdf;
  const f = s.f;
  const hoehe = 104;
  s.platz(hoehe + 92);
  s.ueberschrift('Beschwerden je Tag', 'Höhe = stärkste Beschwerde des Tages (0–10)');
  const x0 = BP_M + 18;
  const cb = BP_IW - 18;
  const top = s.y + 4;
  const basis = top + hoehe;
  const yVon = (w) => basis - (w / 10) * hoehe;
  [0, 5, 10].forEach((v) => {
    const y = yVon(v);
    p.linie(x0, y, x0 + cb, y, { farbe: v ? f.linie : '#BFB4BA', breite: v ? 0.5 : 0.8, strich: v ? [2, 2] : null });
    p.text(x0 - 5, y + 2.5, String(v), { groesse: 6.5, farbe: f.leise, ausrichtung: 'rechts' });
  });
  const n = b.reihe.length;
  const slot = cb / Math.max(1, n);
  const bb = Math.max(1.2, Math.min(14, slot * 0.66));
  const jede = n <= 16 ? 1 : Math.ceil(n / 15);
  b.reihe.forEach((t, i) => {
    const mx = x0 + slot * i + slot / 2;
    if (!t.notiert) {
      p.rechteck(mx - bb / 2, basis - 1.6, bb, 1.6, { fuellung: t.kopf ? BP_AMPEL.kopf : BP_AMPEL.leer });
    } else {
      const w = Math.max(0, Math.min(10, t.wert || 0));
      const h = Math.max(2, (w / 10) * hoehe);
      p.rechteck(mx - bb / 2, basis - h, bb, h, { fuellung: bpStaerkeFarbe(w), radius: Math.min(2.5, bb / 3) });
    }
    // Unter der Achse: Periode und Kopfschmerz als Punkte.
    if (b.blutung[t.am]) p.kreis(mx, basis + 6, Math.min(2.4, slot / 2.4), { fuellung: f.akzent });
    if (t.kopf) p.raute(mx, basis + 13, Math.min(2.6, slot / 2.2), { fuellung: BP_AMPEL.kopf });
    if (i % jede === 0 || i === n - 1) {
      if (i === n - 1 && i % jede !== 0 && (i % jede) < jede * 0.6) return;
      const tag = Number(t.am.slice(8, 10));
      const mon = Number(t.am.slice(5, 7));
      p.text(mx, basis + 24, `${tag}.${mon}.`, { groesse: 6, farbe: f.leise, ausrichtung: 'mitte' });
    }
  });
  s.y = basis + 36;
  // Legende
  let x = BP_M;
  const legende = [
    ['k', BP_AMPEL.ok, 'beschwerdefrei'], ['k', BP_AMPEL.leicht, '1–3'], ['k', BP_AMPEL.warn, '4–6'],
    ['k', BP_AMPEL.bad, '7–10'], ['l', BP_AMPEL.leer, 'nichts eingetragen'],
  ];
  if (Object.keys(b.blutung).length) legende.push(['p', f.akzent, 'Periode']);
  if (b.reihe.some((t) => t.kopf)) legende.push(['r', BP_AMPEL.kopf, 'Kopfschmerz (getrennt gezählt)']);
  legende.forEach(([art, farbe, name]) => {
    if (art === 'p') p.kreis(x + 3.5, s.y - 2.6, 2.6, { fuellung: farbe });
    else if (art === 'r') p.raute(x + 3.5, s.y - 2.6, 3, { fuellung: farbe });
    else if (art === 'l') p.rechteck(x, s.y - 3.5, 8, 1.8, { fuellung: farbe });
    else p.rechteck(x, s.y - 7, 8, 8, { fuellung: farbe, radius: 2 });
    x += 12 + p.text(x + 12, s.y, name, { groesse: 7, farbe: f.leise }) + 12;
  });
  s.y += 16;
}

/** Wie sich die eingetragenen Tage auf die Stärken verteilen – ein geteilter Balken. */
function bpStufen(s, b) {
  const summe = b.stufen.reduce((a, x) => a + x.n, 0);
  if (!summe) return;
  const p = s.pdf;
  const f = s.f;
  s.platz(62);
  s.ueberschrift('Stärke an den eingetragenen Tagen', `${mehrzahl(summe, 'eingetragener Tag', 'eingetragene Tage')}, je Tag die stärkste Beschwerde`);
  const h = 17;
  p.ausschnitt(BP_M, s.y, BP_IW, h, 5, () => {
    let x = BP_M;
    b.stufen.forEach((st) => {
      if (!st.n) return;
      const w = (BP_IW * st.n) / summe;
      p.rechteck(x, s.y, w + 0.5, h, { fuellung: st.farbe });
      const t = `${st.n}`;
      if (p.breite(t, 8, true) + 8 < w) p.text(x + w / 2, s.y + 11.8, t, { groesse: 8, fett: true, farbe: BP_AMPEL.weiss, ausrichtung: 'mitte' });
      x += w;
    });
  });
  s.y += h + 11;
  let x = BP_M;
  b.stufen.forEach((st) => {
    p.rechteck(x, s.y - 7, 8, 8, { fuellung: st.farbe, radius: 2 });
    x += 12 + p.text(x + 12, s.y, `${st.name}: ${mehrzahl(st.n, 'Tag', 'Tage')} (${Math.round((st.n / summe) * 100)} %)`, { groesse: 7.4, farbe: f.text }) + 14;
  });
  s.y += 16;
}

/** Zwei Spalten mit Balken: nach Art und nach Tageszeit. */
function bpArtUndZeit(s, b) {
  if (!b.arten.length && !b.zeiten.length) return;
  const p = s.pdf;
  const f = s.f;
  const arten = b.arten.slice(0, 8);
  const reihen = Math.max(arten.length, b.zeiten.length);
  s.platz(34 + reihen * 14);
  const sp = (BP_IW - 24) / 2;
  const y0 = s.y + 6;
  const xr = BP_M + sp + 24;
  p.text(BP_M, y0, 'Beschwerden nach Art', { groesse: 10.5, fett: true, farbe: f.text });
  p.text(xr, y0, 'Beschwerden nach Tageszeit', { groesse: 10.5, fett: true, farbe: f.text });
  // Die Balken enden vor der längsten Zahl rechts daneben.
  const rechtsA = Math.max(0, ...arten.map((a) => p.breite(mehrzahl(a.anzahl, 'Mal', 'Mal'), 7.6)));
  const zeitText = (t) => `${t.anzahl} Mal, im Mittel ${fmtZahl(t.schnitt)}`;
  const rechtsZ = Math.max(0, ...b.zeiten.map((t) => p.breite(zeitText(t), 7.6)));
  const zeile = (x, y, name, anzahl, max, rechts, farbe, rb) => {
    p.text(x, y, p.kuerzen(name, 96, 8.2), { groesse: 8.2, farbe: f.text });
    const bx = x + 100;
    const bw = sp - 100 - rb - 8;
    p.rechteck(bx, y - 7, bw, 7, { fuellung: f.flaeche, rand: f.linie, linie: 0.4, radius: 3.5 });
    if (anzahl) p.rechteck(bx, y - 7, Math.max(7, (bw * anzahl) / max), 7, { fuellung: farbe, radius: 3.5 });
    p.text(x + sp, y, rechts, { groesse: 7.6, farbe: f.leise, ausrichtung: 'rechts' });
  };
  let y = y0 + 17;
  const maxA = Math.max(1, ...arten.map((a) => a.anzahl));
  arten.forEach((a) => { zeile(BP_M, y, a.name, a.anzahl, maxA, mehrzahl(a.anzahl, 'Mal', 'Mal'), f.akzent, rechtsA); y += 14; });
  if (b.arten.length > arten.length) {
    p.text(BP_M, y, `und ${b.arten.length - arten.length} weitere`, { groesse: 7.2, kursiv: true, farbe: f.leise });
    y += 12;
  }
  let y2 = y0 + 17;
  const maxZ = Math.max(1, ...b.zeiten.map((t) => t.anzahl));
  b.zeiten.forEach((t) => {
    zeile(xr, y2, t.name, t.anzahl, maxZ, zeitText(t), bpStaerkeFarbe(Math.round(t.schnitt)), rechtsZ);
    y2 += 14;
  });
  if (b.zeiten.length) {
    p.text(xr, y2, 'Farbe = mittlere Stärke zu dieser Tageszeit', { groesse: 6.8, kursiv: true, farbe: f.leise });
    y2 += 10;
  }
  s.y = Math.max(y, y2) + 10;
}

/** „Wann und wobei“ (Fassung 41) – nur gezählt, mit Anteil, wie unter „Muster“. */
function bpWobei(s, b) {
  const w = b.wobei;
  if (!w) return;
  const p = s.pdf;
  const f = s.f;
  s.platz(40 + w.zeilen.length * 14 + 34);
  s.ueberschrift('Wann und wobei', `gezählt seit ${fmtDatum(w.seit, true)}`);
  w.zeilen.forEach((x) => {
    const name = x.name.charAt(0).toUpperCase() + x.name.slice(1);
    p.text(BP_M, s.y, name, { groesse: 8.2, farbe: f.text });
    const bx = BP_M + 130;
    const bw = 200;
    p.rechteck(bx, s.y - 7, bw, 7, { fuellung: f.flaeche, rand: f.linie, linie: 0.4, radius: 3.5 });
    if (x.anzahl) p.rechteck(bx, s.y - 7, Math.max(7, bw * x.anteil), 7, { fuellung: f.akzent, radius: 3.5 });
    p.text(bx + bw + 10, s.y, `${x.anzahl} von ${w.basis} · ${Math.round(x.anteil * 100)} %`, { groesse: 7.6, farbe: f.leise });
    s.y += 14;
  });
  s.y += 1;
  s.absatz(`Gezählt sind die Beschwerden seit ${fmtDatum(w.seit, true)}, als das zum ersten Mal angegeben wurde. `
    + 'Die Angabe ist freiwillig: Eine Beschwerde ohne sie zählt hier als „nicht dabei“. '
    + 'Die Zahlen zeigen, was zusammen vorkam, nicht woran es liegt.', { groesse: 7.4, zeile: 9.4, farbe: f.leise });
  s.y += 8;
}

/** Die Zeilen der ÜBERSICHT, die keine Kachel haben (Kopfschmerz, Aktivitäten, Wasser). */
function bpUebersichtRest(s, b) {
  const ab = b.teile.abschnitte.find((a) => a.titel === 'ÜBERSICHT');
  if (!ab) return;
  const kacheln = /^ {2}(Tage mit Eintragung|Tage mit Beschwerden|Stärke im Mittel|Höchster Wert|Mahlzeiten eingetragen|Medikamenteneinnahmen) /;
  const rest = [];
  let weg = false;
  ab.zeilen.forEach((zl) => {
    if (/^ {2}\S/.test(zl)) weg = kacheln.test(zl);
    if (!weg && zl.trim()) rest.push(zl);
  });
  if (!rest.length) return;
  bpWortlaut(s, { titel: 'AUSSERDEM IN DER ÜBERSICHT', zeilen: rest });
}

/* ---------- Seite 2: Mittel ---------- */

function bpMittel(s, b, nachWortlaut) {
  const p = s.pdf;
  const f = s.f;
  s.teil('Eingenommene Mittel', 'So eingetragen, wie sie im Tagebuch stehen – gezählt, ohne Bewertung.');
  if (!b.mittel.length) {
    s.absatz('Im Zeitraum ist kein Mittel eingetragen.', { farbe: f.leise });
    s.y += 6;
  } else {
    const sp = { name: BP_M + 6, n: BP_M + 222, tage: BP_M + 272, strich: BP_M + 290, zuletzt: BP_M + BP_IW - 6 };
    const strichB = sp.zuletzt - 58 - sp.strich;
    const kopf = () => {
      const k = { groesse: 7, fett: true, farbe: f.leise };
      p.text(sp.name, s.y, 'Mittel (wie eingetragen)', k);
      p.text(sp.n, s.y, 'Einnahmen', { ...k, ausrichtung: 'rechts' });
      p.text(sp.tage, s.y, 'Tage', { ...k, ausrichtung: 'rechts' });
      p.text(sp.strich, s.y, `Einnahmetage ${berichtSpanneKurz(b.von, b.bis)}`, k);
      p.text(sp.zuletzt, s.y, 'zuletzt', { ...k, ausrichtung: 'rechts' });
      p.linie(BP_M, s.y + 4, BP_M + BP_IW, s.y + 4, { farbe: f.linie, breite: 0.7 });
      s.y += 8;
    };
    kopf();
    b.mittel.forEach((v, i) => {
      const namen = p.umbrechen(v.text, sp.n - 50 - sp.name, 8.6, true);
      const h = 8 + namen.length * 10.6 + (v.form ? 10 : 0);
      if (s.platz(h + 4)) kopf();
      if (i % 2 === 0) p.rechteck(BP_M, s.y, BP_IW, h, { fuellung: f.flaeche });
      const yb = s.y + 13;
      namen.forEach((zl, j) => p.text(sp.name, yb + j * 10.6, zl, { groesse: 8.6, fett: true, farbe: f.text }));
      if (v.form) p.text(sp.name, yb + namen.length * 10.6 - 0.5, `Form: ${v.form}`, { groesse: 7.4, farbe: f.leise });
      p.text(sp.n, yb, `${v.n}`, { groesse: 8.6, farbe: f.text, ausrichtung: 'rechts' });
      p.text(sp.tage, yb, `${v.tage.length}`, { groesse: 8.6, farbe: f.text, ausrichtung: 'rechts' });
      // Ein Strich je Tag im Zeitraum, gefüllt an den Einnahmetagen.
      const tage = b.tageGesamt;
      const st = strichB / tage;
      p.rechteck(sp.strich, yb - 6.5, strichB, 7, { fuellung: BP_AMPEL.weiss, rand: f.linie, linie: 0.4, radius: 2 });
      v.tage.forEach((iso) => {
        const k = tageDazwischen(b.von, iso);
        p.rechteck(sp.strich + k * st, yb - 6.5, Math.max(0.8, st - (st > 3 ? 0.8 : 0)), 7, { fuellung: f.akzent });
      });
      p.text(sp.zuletzt, yb, fmtDatum(v.tage[v.tage.length - 1]), { groesse: 7.6, farbe: f.leise, ausrichtung: 'rechts' });
      s.y += h;
    });
    s.y += 12;
  }
  /* Die Paare, wie im Textbericht unter „EINGENOMMENE MITTEL“. */
  if (b.paare.length) {
    s.ueberschrift('Zusammen eingetragen', 'wie im Textbericht – die Einordnung machen Praxis oder Apotheke');
    b.paare.forEach((x) => {
      bpWortlaut(s, { titel: 'ZUSAMMEN EINGETRAGEN', zeilen: [`  ${x.satz}`, `  ${x.frage}`] }, { titel: false, rahmen: f.akzent });
    });
  }
  nachWortlaut.forEach((a) => bpWortlaut(s, a));
}

/* ---------- Tag für Tag ---------- */

const BP_SP = (() => {
  const datum = 46;
  const rest = BP_IW - datum;
  const essen = rest * 0.31;
  const beschwerden = rest * 0.24;
  const mittel = rest * 0.20;
  const sonst = rest - essen - beschwerden - mittel;
  const x = [BP_M, BP_M + datum, BP_M + datum + essen, BP_M + datum + essen + beschwerden, BP_M + datum + essen + beschwerden + mittel];
  return { x, b: [datum, essen, beschwerden, mittel, sonst] };
})();
const BP_TAB_G = 7.2;
const BP_TAB_Z = 9;

function bpTagZeilen(p, t) {
  const spalten = [t.essen, t.beschwerden, t.mittel, t.sonst];
  // Beschwerden und Periode haben vorn einen Punkt, der Text rückt dafür ein.
  return spalten.map((liste, i) => liste.map((e) => ({
    e, zeilen: p.umbrechen(e.text, BP_SP.b[i + 1] - 8 - (i === 1 || e.periode ? 7 : 0), BP_TAB_G),
  })));
}

function bpTabelle(s, b) {
  const p = s.pdf;
  const f = s.f;
  s.neuerTeil();
  s.teil('Tag für Tag', 'Nur Tage mit Einträgen. Uhrzeit, wie eingetragen; bei Beschwerden die Stärke von 0 bis 10.');
  const kopf = () => {
    p.rechteck(BP_M, s.y - 9, BP_IW, 14, { fuellung: f.weich, radius: 3 });
    ['Datum', 'Mahlzeiten', 'Beschwerden', 'Mittel', 'Notizen und anderes'].forEach((n, i) => {
      p.text(BP_SP.x[i] + 4, s.y, n, { groesse: 7.2, fett: true, farbe: f.text });
    });
    s.y += 9;
  };
  kopf();
  b.tageListe.forEach((t, nr) => {
    const spalten = bpTagZeilen(p, t);
    const hoehen = spalten.map((sp) => sp.reduce((h, x) => h + x.zeilen.length * BP_TAB_Z + 1.5, 0));
    const h = Math.max(BP_TAB_Z * 2 + 2, ...hoehen) + 7;
    if (s.y + h > BP_UNTEN) {
      s.seite();
      kopf();
    }
    if (nr % 2 === 1) p.rechteck(BP_M, s.y, BP_IW, h, { fuellung: f.flaeche });
    p.linie(BP_M, s.y + h, BP_M + BP_IW, s.y + h, { farbe: f.linie, breite: 0.4 });
    const y0 = s.y + 10;
    const [wt, rest] = fmtDatum(t.iso).split(', ');
    p.text(BP_SP.x[0] + 4, y0, wt, { groesse: 7.4, fett: true, farbe: f.text });
    p.text(BP_SP.x[0] + 4, y0 + BP_TAB_Z, rest, { groesse: 7.4, farbe: f.text });
    spalten.forEach((sp, i) => {
      let y = y0;
      const x = BP_SP.x[i + 1] + 4;
      sp.forEach(({ e, zeilen }) => {
        let xt = x;
        if (i === 1) {
          if (e.kopf) p.raute(x + 2.5, y - 2.6, 2.8, { fuellung: BP_AMPEL.kopf });
          else p.kreis(x + 2.5, y - 2.6, 2.5, { fuellung: bpStaerkeFarbe(e.staerke) });
          xt = x + 7;
        }
        if (i === 3 && e.periode) {
          p.kreis(x + 2.5, y - 2.6, 2.5, { fuellung: f.akzent });
          xt = x + 7;
        }
        zeilen.forEach((zl, j) => p.text(xt, y + j * BP_TAB_Z, zl, {
          groesse: BP_TAB_G, farbe: f.text, kursiv: !!e.notiz,
        }));
        y += zeilen.length * BP_TAB_Z + 1.5;
      });
    });
    s.y += h;
  });
  s.y += 10;
}

/* ---------- Termin und eigene Fragen (Fassung 43) ---------- */

/** Der Kasten „Termin und eigene Fragen“ – im Wortlaut des Textberichts (terminAbschnitt). */
function bpTermin(s, b) {
  const p = s.pdf;
  const f = s.f;
  // Zeilen des Textberichts zu Absätzen: „- “ beginnt eine Frage, vier
  // Leerzeichen setzen die vorige fort, alles andere steht für sich.
  const teile = [];
  b.termin.zeilen.forEach((zl) => {
    if (zl.startsWith('  - ')) teile.push({ strich: true, text: zl.slice(4) });
    else if (zl.startsWith('    ') && teile.length) teile[teile.length - 1].text += ` ${zl.trim()}`;
    else teile.push({ strich: false, text: zl.trim() });
  });
  const hoehe = teile.reduce((h, t) => h + p.umbrechen(t.text, BP_IW - 40, 8.8).length * 11.4 + 2, 0) + 24;
  s.ueberschrift('Termin und eigene Fragen', 'selbst eingetragen');
  s.platz(Math.min(hoehe, (BP_UNTEN - BP_OBEN) * 0.6));
  const start = s.y - 4;
  const seite = p.aktuell;
  s.y += 10;
  teile.forEach((t) => {
    if (t.strich) {
      s.platz(11.4);
      p.kreis(BP_M + 17, s.y - 3, 1.6, { fuellung: f.akzent });
      s.absatz(t.text, { x: BP_M + 24, breite: BP_IW - 36 });
    } else {
      s.absatz(t.text, { x: BP_M + 12, breite: BP_IW - 24, fett: /^(Nächster Termin|Meine Fragen)/.test(t.text) });
    }
    s.y += 2;
  });
  if (p.aktuell === seite) p.rechteck(BP_M, start, BP_IW, s.y - start, { rand: f.akzent, linie: 0.9, radius: 6 });
  s.y += 14;
}

/* ---------- Fußzeile ---------- */

function bpFusszeilen(pdf, b, f) {
  const rechts = `${berichtSpanneKurz(b.von, b.bis)}`;
  for (let i = 0; i < pdf.anzahl; i++) {
    pdf.aufSeite(i);
    pdf.linie(BP_M, A4.h - 40, BP_M + BP_IW, A4.h - 40, { farbe: f.linie, breite: 0.5 });
    pdf.text(BP_M, A4.h - 28, BERICHT_PDF_FUSS, { groesse: 7, farbe: f.akzent, fett: true });
    pdf.text(BP_M + BP_IW, A4.h - 28, `${rechts}  ·  Seite ${i + 1} von ${pdf.anzahl}`, { groesse: 7, farbe: f.leise, ausrichtung: 'rechts' });
  }
}

/* ---------- Das Ganze ---------- */

/**
 * Der Bericht als PDF-Datei (Bytes). Synchron – auf dem iPhone muss
 * navigator.share gleich nach dem Tippen kommen, ohne await davor.
 *
 * @param {object} zustand  der Speicherstand (store.zustandLesen())
 * @param {string} von, bis ISO-Daten, einschließlich – wie beim Textbericht
 */
export function berichtPdf(zustand, von, bis, { datum = new Date() } = {}) {
  const b = berichtPdfDaten(zustand, von, bis);
  const f = berichtPalette(zustand.theme);
  const pdf = new Pdf({ titel: `${BERICHT_PDF_TITEL} ${berichtSpanneKurz(von, bis)}`, autor: '', datum });
  const s = new BpSatz(pdf, f);
  pdf.neueSeite();
  bpKopf(s, b, datum);
  if (b.leer) {
    s.absatz(BP_LEER, { groesse: 11, farbe: f.leise });
    if (b.termin) {
      s.y += 10;
      bpTermin(s, b);
    }
  } else {
    const ab = b.teile.abschnitte;
    const genommen = new Set();
    const nimm = (muster) => ab.filter((a) => !genommen.has(a) && bpPasst(muster, a.titel)).map((a) => { genommen.add(a); return a; });
    ab.filter((a) => bpPasst(BP_UEBERBLICK, a.titel)).forEach((a) => genommen.add(a));
    ab.filter((a) => bpPasst(BP_TABELLE, a.titel)).forEach((a) => genommen.add(a));
    ab.filter((a) => bpPasst(BP_TERMIN, a.titel)).forEach((a) => genommen.add(a));
    const oben = nimm(BP_OBEN_WORTLAUT);
    // Warnzeichen und Waage ganz oben, wie im Textbericht – vor den Zahlen.
    oben.filter((a) => /WARNZEICHEN|GEWICHT/.test(a.titel)).forEach((a) => bpWortlaut(s, a, { rahmen: a.titel.startsWith('!!') ? null : f.linie }));
    // Dann der nächste Termin und die eigenen Fragen (Fassung 43), wenn es sie gibt.
    if (b.termin) bpTermin(s, b);
    bpKacheln(s, b);
    bpVerlauf(s, b);
    bpStufen(s, b);
    bpArtUndZeit(s, b);
    bpWobei(s, b);
    oben.filter((a) => /RICHTUNG|IN KÜRZE/.test(a.titel)).forEach((a) => bpWortlaut(s, a));
    bpUebersichtRest(s, b);

    // Dann die Mittel. „EINGENOMMENE MITTEL“ steht als Tabelle da.
    const mittelTeile = nimm(BP_MITTEL).filter((a) => a.titel !== 'EINGENOMMENE MITTEL');
    s.neuerTeil();
    bpMittel(s, b, mittelTeile);

    // Mahlzeiten und Auslöser, mit dem Schluss des Textberichts.
    const essen = nimm(BP_ESSEN);
    s.neuerTeil();
    s.teil('Mahlzeiten und mögliche Auslöser', 'Wörtlich aus dem Textbericht – mit seinen Fallzahlen und Vorbehalten.');
    if (essen.length) essen.forEach((a) => bpWortlaut(s, a));
    else {
      s.absatz('Im Textbericht steht für diesen Zeitraum kein Abschnitt dazu – entweder ist nichts aufgefallen, '
        + 'oder es gab zu wenige Mahlzeiten für einen Vergleich.', { farbe: f.leise });
      s.y += 8;
    }
    if (b.teile.schluss.length) {
      bpWortlaut(s, { titel: 'SO SIND DIE ZAHLEN ZU LESEN', zeilen: b.teile.schluss.map((z) => `  ${z}`) }, { rahmen: f.linie });
    }

    // Alles Übrige aus dem Textbericht, in seiner Reihenfolge.
    const weitere = ab.filter((a) => !genommen.has(a));
    if (weitere.length) {
      s.neuerTeil();
      s.teil('Weitere Abschnitte aus dem Bericht', 'Wortlaut wie im Textbericht.');
      weitere.forEach((a) => bpWortlaut(s, a));
    }

    if (b.tageListe.length) bpTabelle(s, b);
  }
  bpFusszeilen(pdf, b, f);
  return pdf.bytes();
}
