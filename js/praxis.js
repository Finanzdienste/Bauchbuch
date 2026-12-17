/*
 * Ärzte und Praxen, kommende Termine, eigene Fragen und die Notrufnummern
 * (Fassung 43).
 *
 * Für alle, die mehrere Praxen haben und deren Nummer nicht jedes Mal suchen
 * wollen: Unter „Mehr“ › „Meine Mittel“ steht eine kleine Liste mit Name,
 * Fach, Telefon und, wenn gewünscht, Adresse und Notiz. Ein Mittel kann die
 * Praxis nennen, die es verschreibt; daneben steht dann ein Knopf zum Anrufen
 * (ein gewöhnlicher tel:-Link – gewählt wird vom Telefon, nicht von der App).
 *
 * Unter „Mehr“ › „Arzttermine“ kommen zu den gewesenen Terminen die
 * kommenden: Tag, Uhrzeit, Praxis und Anlass, als Kalenderdatei zum
 * Mitnehmen (terminIcs), und eine Liste eigener Fragen zum Abhaken. Ein Termin
 * in den nächsten TERMIN_VORLAUF Tagen steht auch auf „Tag“.
 *
 * Die Notrufnummern stehen als schmale Leiste oben auf „Tag“: 112, der
 * ärztliche Bereitschaftsdienst 116 117, der Giftnotruf des eigenen
 * Bundeslands und die TelefonSeelsorge.
 *
 * Reine Rechnung und Textbau: Nichts hier liest den Speicher, nichts geht ins
 * Netz. Was gespeichert wird, bringen die …Sauber-Funktionen in Form – beim
 * Anlegen wie beim Einlesen einer Sicherung.
 */
import { istISO, istUhr, pad2, plusTage, tageDazwischen } from './datum.js';

/* ==================== Notrufnummern ==================== */

/*
 * Die bundesweiten Nummern. `waehlen` ist, was im tel:-Link steht, `zeigen`,
 * was auf dem Knopf steht. 112 ist der europaweite Notruf (Rettungsdienst und
 * Feuerwehr), 116 117 der ärztliche Bereitschaftsdienst der Kassenärztlichen
 * Vereinigungen außerhalb der Sprechzeiten, 0800 111 0 111 die
 * TelefonSeelsorge (kostenfrei, rund um die Uhr; daneben gibt es 0800 111 0 222
 * und 116 123).
 */
export const NOTRUFE = [
  { id: 'notruf', zeigen: '112', waehlen: '112', name: 'Notruf 112 (Rettungsdienst)' },
  { id: 'bereitschaft', zeigen: '116 117', waehlen: '116117', name: 'Ärztlicher Bereitschaftsdienst 116 117' },
  { id: 'seelsorge', zeigen: '0800 111 0 111', waehlen: '08001110111', name: 'TelefonSeelsorge 0800 111 0 111' },
];

/*
 * Bundesland → Giftnotruf. Die Giftinformationszentren in Deutschland sind
 * nach Ländern aufgeteilt (Liste des Bundesinstituts für Risikobewertung,
 * „Giftinformationszentren der Länder“): Freiburg für Baden-Württemberg,
 * München für Bayern, Berlin für Berlin und Brandenburg, das GIZ-Nord in
 * Göttingen für Bremen, Hamburg, Niedersachsen und Schleswig-Holstein, Mainz
 * für Hessen und Rheinland-Pfalz, Bonn für Nordrhein-Westfalen, Homburg für
 * das Saarland und das Gemeinsame Giftinformationszentrum in Erfurt für
 * Mecklenburg-Vorpommern, Sachsen, Sachsen-Anhalt und Thüringen. Im
 * Zweifel und immer bei Atemnot oder Bewusstlosigkeit: 112.
 */
export const BUNDESLAENDER = [
  ['BW', 'Baden-Württemberg', '0761 19240'],
  ['BY', 'Bayern', '089 19240'],
  ['BE', 'Berlin', '030 19240'],
  ['BB', 'Brandenburg', '030 19240'],
  ['HB', 'Bremen', '0551 19240'],
  ['HH', 'Hamburg', '0551 19240'],
  ['HE', 'Hessen', '06131 19240'],
  ['MV', 'Mecklenburg-Vorpommern', '0361 730730'],
  ['NI', 'Niedersachsen', '0551 19240'],
  ['NW', 'Nordrhein-Westfalen', '0228 19240'],
  ['RP', 'Rheinland-Pfalz', '06131 19240'],
  ['SL', 'Saarland', '06841 19240'],
  ['SN', 'Sachsen', '0361 730730'],
  ['ST', 'Sachsen-Anhalt', '0361 730730'],
  ['SH', 'Schleswig-Holstein', '0551 19240'],
  ['TH', 'Thüringen', '0361 730730'],
];

/** Ein Bundesland-Kürzel, wie es gespeichert wird – oder null. */
export function bundeslandSauber(code) {
  return BUNDESLAENDER.some(([k]) => k === code) ? code : null;
}

/** Der Giftnotruf fürs Bundesland: { land, zeigen, waehlen } – oder null ohne Angabe. */
export function giftnotrufVon(code) {
  const b = BUNDESLAENDER.find(([k]) => k === code);
  return b ? { land: b[1], zeigen: b[2], waehlen: b[2].replace(/\D/g, '') } : null;
}

/* ==================== Telefon ==================== */

const textSauber = (v, max) => Array.from(String(v == null ? '' : v)
  .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('').trim();

/**
 * Eine Telefonnummer, wie man sie tippt – Ziffern, +, Leerzeichen, /, - und
 * Klammern, mindestens drei Ziffern. Sonst ''.
 */
export function telSauber(v) {
  const t = textSauber(v, 30);
  return /^\+?[\d /()-]{3,30}$/.test(t) && (t.match(/\d/g) || []).length >= 3 ? t : '';
}

/** Für einen tel:-Link: nur + (vorn) und Ziffern. */
export function telLink(tel) {
  const t = String(tel || '').trim();
  return `tel:${t.startsWith('+') ? '+' : ''}${t.replace(/\D/g, '')}`;
}

/* ==================== Ärzte und Praxen ==================== */

export const AERZTE_HOECHSTENS = 20;
export const ARZT_GRENZEN = { name: 60, fach: 40, tel: 30, adresse: 120, notiz: 200 };

/** Eine Praxis in ihrer gespeicherten Form – oder null ohne Namen. */
export function arztSauber(x, id = null) {
  if (!x || typeof x !== 'object') return null;
  const name = textSauber(x.name, ARZT_GRENZEN.name);
  const kennung = typeof x.id === 'string' && /^[\w:-]{1,40}$/.test(x.id) ? x.id : id;
  if (!name || !kennung) return null;
  return {
    id: kennung,
    name,
    fach: textSauber(x.fach, ARZT_GRENZEN.fach),
    tel: telSauber(x.tel),
    adresse: textSauber(x.adresse, ARZT_GRENZEN.adresse),
    notiz: textSauber(x.notiz, ARZT_GRENZEN.notiz),
  };
}

/** Eine Liste von Praxen: nur gültige, jede Kennung einmal, höchstens AERZTE_HOECHSTENS. */
export function aerzteSauber(roh) {
  if (!Array.isArray(roh)) return [];
  const ids = new Set();
  return roh.map((x) => arztSauber(x)).filter((a) => a && !ids.has(a.id) && ids.add(a.id))
    .slice(0, AERZTE_HOECHSTENS);
}

/** „Name · Fach“ oder nur der Name. */
export function praxisName(a) {
  if (!a) return '';
  return a.fach ? `${a.name} · ${a.fach}` : a.name;
}

/* ==================== Kommende Termine ==================== */

/** So viele Tage im Voraus steht ein Termin auf „Tag“. */
export const TERMIN_VORLAUF = 14;
export const TERMIN_ANLASS_MAX = 80;
export const TERMINE_HOECHSTENS = 30;

/** Ein kommender Termin in seiner gespeicherten Form – oder null. */
export function terminSauber(x, praxisIds = null) {
  if (!x || typeof x !== 'object' || !istISO(x.am)) return null;
  if (typeof x.id !== 'string' || !/^[\w:-]{1,40}$/.test(x.id)) return null;
  const praxis = typeof x.praxis === 'string' && (!praxisIds || praxisIds.has(x.praxis)) ? x.praxis : null;
  return {
    id: x.id,
    am: x.am,
    um: istUhr(x.um) ? x.um.padStart(5, '0') : '',
    praxis,
    anlass: textSauber(x.anlass, TERMIN_ANLASS_MAX),
  };
}

/** Die kommenden Termine, nach Zeitpunkt; ohne Uhrzeit zählt der Tag. */
export function termineSauber(roh, praxisIds = null) {
  if (!Array.isArray(roh)) return [];
  const ids = new Set();
  return roh.map((x) => terminSauber(x, praxisIds)).filter((t) => t && !ids.has(t.id) && ids.add(t.id))
    .sort((a, b) => `${a.am}${a.um}`.localeCompare(`${b.am}${b.um}`))
    .slice(0, TERMINE_HOECHSTENS);
}

/** Die Termine ab heute, der nächste zuerst – mit `tage` bis dahin. */
export function kommendeTermine(plan, heute) {
  return termineSauber(plan).filter((t) => t.am >= heute)
    .map((t) => ({ ...t, tage: tageDazwischen(heute, t.am) }));
}

/** Die Termine in den nächsten `tage` Tagen (heute mitgezählt). */
export function baldigeTermine(plan, heute, tage = TERMIN_VORLAUF) {
  return kommendeTermine(plan, heute).filter((t) => t.tage <= tage);
}

/** „heute“, „morgen“, „in 5 Tagen“. */
export function terminAbstand(tage) {
  if (tage <= 0) return 'heute';
  if (tage === 1) return 'morgen';
  return `in ${tage} Tagen`;
}

/* ==================== Kalenderdatei ==================== */

/*
 * Ein einzelner Termin als iCalendar-Datei (RFC 5545), ohne Netz.
 *
 * Die Uhrzeit steht ohne Zeitzone da („floating“): 9:30 heißt 9:30, wo auch
 * immer das Telefon gerade ist, und eine Zeitumstellung verschiebt nichts.
 * Die UID hängt nur an der Kennung des Termins – derselbe Termin zweimal
 * exportiert ersetzt sich in Kalendern, die die UID auswerten. Eine
 * Erinnerung einen Tag vorher (VALARM -P1D); ohne Uhrzeit steht der Termin
 * ganztägig da und erinnert am Vortag um 9 Uhr.
 *
 * In der Datei steht nur, was auch im Kalender stehen soll: Anlass, Praxis,
 * Adresse und Telefon. Die eigenen Fragen nicht – Kalender werden oft über
 * fremde Server abgeglichen, und die Fragen bleiben in Body Check.
 */
const ICS_NL = '\r\n';
const icsKodierer = new TextEncoder();

/** Text für SUMMARY, LOCATION, DESCRIPTION: ohne Steuerzeichen, mit \ ; , maskiert. */
export function icsText(text) {
  return String(text == null ? '' : text)
    .replace(/\r\n|\r|\n/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

/** Zeilen auf 75 Oktette falten, nur zwischen ganzen Zeichen. */
export function icsFalten(zeile) {
  const teile = [];
  let akt = '';
  let laenge = 0;
  for (const z of zeile) {
    const n = icsKodierer.encode(z).length;
    const grenze = teile.length ? 74 : 75;
    if (laenge + n > grenze) {
      teile.push(akt);
      akt = '';
      laenge = 0;
    }
    akt += z;
    laenge += n;
  }
  teile.push(akt);
  return teile.map((t, i) => (i ? ` ${t}` : t)).join(ICS_NL);
}

/** 2027-01-12 + „09:30“ (+ Minuten) → 20270112T093000, in UTC gerechnet, also ohne Zeitumstellung. */
function icsStempel(iso, uhr, plus = 0) {
  const [j, mo, t] = iso.split('-').map(Number);
  const [h, m] = uhr.split(':').map(Number);
  const d = new Date(Date.UTC(j, mo - 1, t, h, m + plus));
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`
    + `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}00`;
}

const icsTag = (iso) => iso.replace(/-/g, '');

function icsJetzt(jetzt) {
  const d = new Date(jetzt);
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`
    + `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;
}

/** Die Überschrift im Kalender: Anlass und Praxis, sonst „Arzttermin“. */
export function terminTitel(t, praxis = null) {
  const teile = [t.anlass, praxis ? praxis.name : ''].filter(Boolean);
  return teile.length ? teile.join(' – ') : 'Arzttermin';
}

/**
 * Die Kalenderdatei zu einem Termin.
 *
 * @param {object} t        der Termin (terminSauber)
 * @param {object} praxis   die Praxis dazu oder null
 * @param {number} jetzt    Zeitpunkt für DTSTAMP und SEQUENCE (ms)
 */
export function terminIcs(t, praxis = null, jetzt = Date.now()) {
  const titel = terminTitel(t, praxis);
  const beschreibung = [
    praxis ? praxisName(praxis) : '',
    praxis && praxis.tel ? `Telefon ${praxis.tel}` : '',
    t.anlass && praxis ? `Anlass: ${t.anlass}` : '',
    'Eingetragen mit Body Check.',
  ].filter(Boolean).join('\n');
  // SEQUENCE steigt mit jeder neu erzeugten Datei (Minuten seit 2024): Wer
  // nach einer Änderung noch einmal exportiert, ersetzt die ältere Fassung.
  const folge = Math.max(1, Math.floor((jetzt - Date.UTC(2024, 0, 1)) / 60000));
  const zeilen = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Body Check//Arzttermin//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:termin-${t.id}@bodycheck.local`,
    `DTSTAMP:${icsJetzt(jetzt)}`,
    `SEQUENCE:${folge}`,
  ];
  if (t.um) {
    zeilen.push(`DTSTART:${icsStempel(t.am, t.um)}`, `DTEND:${icsStempel(t.am, t.um, 60)}`);
  } else {
    zeilen.push(`DTSTART;VALUE=DATE:${icsTag(t.am)}`, `DTEND;VALUE=DATE:${icsTag(plusTage(t.am, 1))}`);
  }
  zeilen.push(icsFalten(`SUMMARY:${icsText(titel)}`));
  if (praxis && praxis.adresse) zeilen.push(icsFalten(`LOCATION:${icsText(praxis.adresse)}`));
  zeilen.push(
    icsFalten(`DESCRIPTION:${icsText(beschreibung)}`),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    icsFalten(`DESCRIPTION:${icsText(`Morgen: ${titel}`)}`),
    t.um ? 'TRIGGER:-P1D' : 'TRIGGER:-PT15H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  );
  return zeilen.join(ICS_NL) + ICS_NL;
}

/** Dateiname ohne Umlaute: arzttermin-2027-01-12.ics */
export function terminIcsName(t) {
  return `arzttermin-${t.am}.ics`;
}

/* ==================== Eigene Fragen ==================== */

export const FRAGE_MAX = 200;
export const FRAGEN_HOECHSTENS = 40;

/** Eigene Fragen: { id, text, erledigt, am } – nur mit Text, jede Kennung einmal. */
export function fragenSauber(roh) {
  if (!Array.isArray(roh)) return [];
  const ids = new Set();
  return roh.filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && /^[\w:-]{1,40}$/.test(x.id))
    .map((x) => ({
      id: x.id,
      text: textSauber(x.text, FRAGE_MAX),
      erledigt: x.erledigt === true,
      am: istISO(x.am) ? x.am : null,
    }))
    .filter((x) => x.text && !ids.has(x.id) && ids.add(x.id))
    .slice(0, FRAGEN_HOECHSTENS);
}

/** Die offenen Fragen. */
export const offeneFragen = (fragen) => fragenSauber(fragen).filter((f) => !f.erledigt);

/**
 * Was der Bericht über den nächsten Termin und die eigenen Fragen sagt:
 * { termin, praxis, fragen } oder null, wenn es nichts gibt. Gezählt ab
 * `bis` (dem Ende des Berichtszeitraums), damit ein Bericht über einen
 * vergangenen Zeitraum nicht von der Uhr abhängt.
 */
export function terminFuerBericht(zustand, bis) {
  const plan = Array.isArray(zustand.terminPlan) ? zustand.terminPlan : [];
  const termin = kommendeTermine(plan, bis)[0] || null;
  const fragen = offeneFragen(zustand.eigeneFragen);
  if (!termin && !fragen.length) return null;
  const aerzte = aerzteSauber(zustand.aerzte);
  const praxis = termin && termin.praxis ? aerzte.find((a) => a.id === termin.praxis) || null : null;
  return { termin, praxis, fragen: fragen.map((f) => f.text) };
}
