/*
 * Vorrat und Rezept (Fassung 43) – reines Zählen.
 *
 * Für alle, die ein Mittel regelmäßig nehmen und nicht erst am letzten Tag
 * merken wollen, dass die Packung leer ist: Unter „Mehr“ › „Meine Mittel“
 * lässt sich bei einem Mittel eintragen, wie viele noch da sind, wie viele am
 * Tag üblich sind und, wenn bekannt, wie viele in einer Packung sind. Daraus
 * zählt die App, wie viele noch da sein müssten und bis wann sie ungefähr
 * reichen – REZEPT_VORLAUF Tage vorher steht auf „Tag“ eine Karte „Neues
 * Rezept holen“.
 *
 * WIE GEZÄHLT WIRD. Ab dem Zeitpunkt, zu dem der Vorrat eingetragen wurde
 * (`seit`), zählt jede Einnahme dieses Mittels im Tagebuch. Dasselbe Mittel
 * heißt derselbe Schlüssel wie bei der Frage vor einer zweiten Einnahme
 * (einnahmeSchluessel in js/store.js; hier als Argument, damit dieses Modul
 * den Speicher nicht kennt): „Beispielmittel 20 mg · morgens“ und „· abends“
 * sind zwei Knöpfe, aber ein Vorrat. Eine Einnahme zählt „am Tag“ geteilt
 * durch die Zahl der Knöpfe dieses Mittels – zwei Knöpfe und 2 am Tag heißt
 * je 1, ein Knopf und ½ am Tag heißt je ½. An einem Tag zählt höchstens die
 * Menge „am Tag“: Wer bei einem Knopf zweimal tippt, weil die Menge auf zwei
 * Mal verteilt ist, wird nicht doppelt gezählt.
 *
 * WAS DARAUS NICHT FOLGT. Die App nimmt an, dass du es nimmst wie
 * eingetragen. Ein Tag ohne Eintrag verbraucht hier nichts, eine geänderte
 * Menge sieht sie nicht. Wer nachzählt, trägt den Vorrat neu ein. „0 am Tag“
 * heißt „bei Bedarf“: Dann rechnet die App nichts vorher, sie merkt sich nur
 * die Zahl. Nie eine Aussage darüber, wie viel genommen werden soll – das
 * steht auf der Packung und sagt die Praxis.
 */
import { istISO, plusTage } from './datum.js';

/** So viele Tage, bevor der Vorrat aufgebraucht ist, heißt es „Neues Rezept holen“. */
export const REZEPT_VORLAUF = 7;
export const VORRAT_GRENZEN = { stand: 5000, proTag: 20, packung: 1000 };

const rund = (n) => Math.round(n * 100) / 100;
const SEIT = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Eine Zahl aus einem Feld: „0,5“, „1.5“, 2 – auf Viertel gerundet, im
 * Bereich. Sonst null.
 */
export function vorratZahl(roh, max, min = 0) {
  const t = typeof roh === 'number' ? roh : Number(String(roh == null ? '' : roh).trim().replace(',', '.'));
  if (typeof roh === 'string' && !roh.trim()) return null;
  if (!Number.isFinite(t) || t < min || t > max) return null;
  return Math.round(t * 4) / 4;
}

/** „24“, „24,5“, „½“, „1½“. */
export function stueckText(n) {
  const x = rund(Number(n) || 0);
  const ganz = Math.floor(x);
  const bruch = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[rund(x - ganz)];
  if (bruch) return `${ganz || ''}${bruch}`;
  return String(x).replace('.', ',');
}

/** Der Zeitpunkt jetzt als 'YYYY-MM-DDTHH:MM' in Ortszeit. */
export function seitStempel(jetzt = Date.now()) {
  const d = new Date(jetzt);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Der Vorrat eines Mittels in seiner gespeicherten Form – oder null.
 * { stand, proTag, packung, seit }: `stand` Stück zum Zeitpunkt `seit`,
 * `proTag` 0 heißt bei Bedarf, `packung` null heißt unbekannt.
 */
export function vorratSauber(roh) {
  if (!roh || typeof roh !== 'object') return null;
  const stand = vorratZahl(roh.stand, VORRAT_GRENZEN.stand);
  const proTag = vorratZahl(roh.proTag, VORRAT_GRENZEN.proTag);
  const m = SEIT.exec(String(roh.seit || ''));
  if (stand === null || proTag === null || !m || !istISO(m[1])) return null;
  const packung = vorratZahl(roh.packung, VORRAT_GRENZEN.packung, 1);
  return { stand, proTag, packung, seit: roh.seit };
}

const zeitVon = (e) => `${e.am}T${/^\d{1,2}:\d{2}$/.test(e.um || '') ? e.um.padStart(5, '0') : '12:00'}`;

/**
 * Wie es um den Vorrat eines Mittels steht – oder null ohne Vorrat.
 *
 *   rest       so viele müssten noch da sein (nie unter 0)
 *   beiBedarf  „0 am Tag“: kein Zählen, keine Vorhersage
 *   gezaehlt   wie viele Einnahmen seit `seit` mitgezählt sind
 *   bis        der letzte Tag, für den es reicht (null bei Bedarf oder leer)
 *   leerAb     ab diesem Tag ist nichts mehr da
 *   rezeptAb   ab diesem Tag heißt es „Neues Rezept holen“ (REZEPT_VORLAUF Tage vor leerAb)
 *   faellig    ob das heute so ist
 *
 * @param {object} m          das Mittel aus „Meine Mittel“ ({ mittel, vorrat })
 * @param {object} o.eintraege  alle Einträge
 * @param {object[]} o.alle     alle Mittel aus „Meine Mittel“ (für die Zahl der Knöpfe)
 * @param {function} o.schluessel  einnahmeSchluessel aus js/store.js
 * @param {string} o.heute      'YYYY-MM-DD'
 */
export function vorratStand(m, { eintraege = [], alle = [], schluessel, heute }) {
  const v = vorratSauber(m && m.vorrat);
  if (!v) return null;
  if (!(v.proTag > 0)) {
    return {
      ...v, rest: v.stand, beiBedarf: true, gezaehlt: 0, bis: null, leerAb: null, rezeptAb: null, faellig: false,
    };
  }
  const k = schluessel(m.mittel);
  const knoepfe = Math.max(1, alle.filter((x) => x && schluessel(x.mittel) === k).length);
  const jeEinnahme = v.proTag / knoepfe;
  const jeTag = new Map();
  let gezaehlt = 0;
  eintraege.forEach((e) => {
    if (!e || e.art !== 'medikament' || !istISO(e.am) || e.am > heute) return;
    if (schluessel(e.mittel) !== k || zeitVon(e) <= v.seit) return;
    gezaehlt += 1;
    jeTag.set(e.am, (jeTag.get(e.am) || 0) + 1);
  });
  let verbraucht = 0;
  jeTag.forEach((n) => { verbraucht += Math.min(v.proTag, n * jeEinnahme); });
  const rest = Math.max(0, rund(v.stand - verbraucht));
  // Was heute noch dazukommt, wenn es läuft wie eingetragen.
  const heuteSchon = Math.min(v.proTag, (jeTag.get(heute) || 0) * jeEinnahme);
  const offenHeute = rund(v.proTag - heuteSchon);
  let bis = null;
  if (rest >= offenHeute - 1e-9) {
    bis = plusTage(heute, Math.floor((rest - offenHeute) / v.proTag + 1e-9));
  } else if (rest > 0) {
    bis = heute;
  }
  const leerAb = bis ? plusTage(bis, 1) : heute;
  const rezeptAb = plusTage(leerAb, -REZEPT_VORLAUF);
  return {
    ...v, rest, beiBedarf: false, gezaehlt, bis, leerAb, rezeptAb, faellig: heute >= rezeptAb,
  };
}

/**
 * Alle Mittel mit Vorrat und ihrem Stand – je Schlüssel nur das erste mit
 * Vorrat (zwei Knöpfe desselben Mittels sind ein Vorrat).
 * [{ m, st }]
 */
export function vorraete(alle, { eintraege, schluessel, heute }) {
  const schon = new Set();
  const raus = [];
  (alle || []).forEach((m) => {
    if (!m || !vorratSauber(m.vorrat)) return;
    const k = schluessel(m.mittel);
    if (schon.has(k)) return;
    schon.add(k);
    raus.push({ m, st: vorratStand(m, { eintraege, alle, schluessel, heute }) });
  });
  return raus;
}

/** Die Mittel, für die jetzt ein Rezept fällig ist – das knappste zuerst. */
export function rezepteFaellig(alle, o) {
  return vorraete(alle, o).filter((x) => x.st.faellig)
    .sort((a, b) => a.st.leerAb.localeCompare(b.st.leerAb) || String(a.m.mittel).localeCompare(String(b.m.mittel)));
}

/**
 * Der früheste Tag, ab dem für irgendein Mittel ein Rezept fällig ist – oder
 * null. Das ist das Einzige, was für die Erinnerung ans Rezept an den Server
 * geht: ein Datum, nie welches Mittel.
 */
export function rezeptTag(alle, o) {
  const tage = vorraete(alle, o).map((x) => x.st.rezeptAb).filter(Boolean).sort();
  return tage[0] || null;
}

/** „reicht bis ca. Fr, 15.01.“ – oder die passenden Worte bei leer und bei Bedarf. */
export function reichtText(st, fmt, heute) {
  if (!st || st.beiBedarf) return '';
  if (!st.bis) return 'aufgebraucht';
  if (st.bis === heute) return 'reicht noch für heute';
  return `reicht bis ca. ${fmt(st.bis)}`;
}

/** Eine neue Packung dazu: was jetzt noch da ist plus `anzahl`, ab jetzt gezählt. */
export function neuePackung(m, anzahl, o, jetzt = Date.now()) {
  const v = vorratSauber(m && m.vorrat);
  const n = vorratZahl(anzahl, VORRAT_GRENZEN.packung, 0.25);
  if (!v || n === null) return null;
  const st = vorratStand(m, o);
  return { ...v, stand: Math.min(VORRAT_GRENZEN.stand, rund(st.rest + n)), seit: seitStempel(jetzt) };
}
