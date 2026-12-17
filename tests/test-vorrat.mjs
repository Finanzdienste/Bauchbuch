/*
 * Fassung 43, ohne Browser: Vorrat und Rezept (js/rezept.js), Praxen,
 * Termine, Kalenderdatei und Notrufnummern (js/praxis.js), der Abschnitt
 * „Termin und eigene Fragen“ in Textbericht und PDF.
 *
 * Alle Mittel und Praxen hier sind erfunden („Mittel A“, „Praxis Beispiel“).
 * Der Vorrat ist reines Zählen: Geprüft wird, dass die App aus den Einträgen
 * richtig zählt – nie, wie viel genommen werden soll.
 */
import {
  REZEPT_VORLAUF, neuePackung, reichtText, rezeptTag, rezepteFaellig, stueckText, vorratSauber, vorratStand,
  vorratZahl,
} from '../js/rezept.js';
import {
  BUNDESLAENDER, NOTRUFE, arztSauber, baldigeTermine, giftnotrufVon, kommendeTermine, telLink, telSauber,
  terminFuerBericht, terminIcs, terminIcsName,
} from '../js/praxis.js';
import { arztBericht } from '../js/bericht.js';
import { berichtPdf, berichtPdfDaten } from '../js/bericht-pdf.js';
import { einnahmeSchluessel } from '../js/store.js';
import { pruefer } from './umgebung.mjs';

const { check, ende } = pruefer();

const einnahme = (am, um, mittel = 'Mittel A 20 mg') => ({ id: `e${am}${um}${mittel}`, art: 'medikament', am, um, mittel });
const o = (eintraege, alle, heute) => ({ eintraege, alle, schluessel: einnahmeSchluessel, heute });

/* ---------- 1. Zahlen aus dem Feld ---------- */

check(vorratZahl('0,5', 20) === 0.5 && vorratZahl('1.5', 20) === 1.5 && vorratZahl(2, 20) === 2, 'Zahlen: 0,5 · 1.5 · 2');
check(vorratZahl('abc', 20) === null && vorratZahl('-1', 20) === null && vorratZahl('99', 20) === null, 'Unsinn, negativ und zu groß: null');
check(stueckText(0.5) === '½' && stueckText(1.5) === '1½' && stueckText(24) === '24', `Stück als Text (${stueckText(1.5)})`);
check(vorratSauber({ stand: 10, proTag: 1, seit: 'kaputt' }) === null, 'ohne gültiges „seit“ kein Vorrat');

/* ---------- 2. Zählen ---------- */

{
  const m = { id: 'a', mittel: 'Mittel A 20 mg', vorrat: { stand: 10, proTag: 1, packung: 30, seit: '2026-12-10T08:00' } };
  const e = [
    einnahme('2026-12-10', '07:30'), // vor dem Eintragen des Vorrats – zählt nicht
    einnahme('2026-12-11', '08:00'),
    einnahme('2026-12-12', '08:00'),
    einnahme('2026-12-12', '20:00'), // zweimal getippt – an einem Tag höchstens „am Tag“
    einnahme('2026-12-12', '09:00', 'Mittel B'), // ein anderes Mittel
  ];
  const st = vorratStand(m, o(e, [m], '2026-12-12'));
  check(st.rest === 8 && st.gezaehlt === 3, `10 da, zwei Tage gezählt: noch 8 (${st.rest}, ${st.gezaehlt} Einnahmen)`);
  check(st.bis === '2026-12-20' && st.leerAb === '2026-12-21', `reicht bis 20.12. (${st.bis})`);
  check(st.rezeptAb === '2026-12-14' && !st.faellig, `Rezept ab ${REZEPT_VORLAUF} Tage vorher, am 14.12. (${st.rezeptAb})`);
  // Weiter eingetragen wie bisher: am 14. ist es so weit.
  const weiter = [...e, einnahme('2026-12-13', '08:00'), einnahme('2026-12-14', '08:00')];
  const spaeter = vorratStand(m, o(weiter, [m], '2026-12-14'));
  check(spaeter.faellig && spaeter.rest === 6 && spaeter.bis === '2026-12-20', `am 14.12. ist das Rezept fällig (${JSON.stringify(spaeter)})`);
  check(rezepteFaellig([m], o(weiter, [m], '2026-12-14')).length === 1
    && rezepteFaellig([m], o(weiter.slice(0, -1), [m], '2026-12-13')).length === 0,
  'die Karte „Neues Rezept holen“: ab dem 14., nicht am 13.');
  // Ein Tag ohne Eintrag verbraucht nichts – die Vorhersage rückt weiter.
  check(vorratStand(m, o(e, [m], '2026-12-14')).bis === '2026-12-21', 'ohne Einträge am 13. und 14. reicht es einen Tag länger');
  check(rezeptTag([m], o(e, [m], '2026-12-12')) === '2026-12-14', 'der Tag für den Server: 2026-12-14');
  check(reichtText(st, (d) => d, '2026-12-12') === 'reicht bis ca. 2026-12-20', 'reicht bis ca. …');

  // Gleicher Name mit anderer Stärke = derselbe Schlüssel wie bei der Frage vor einer zweiten Einnahme.
  const st2 = vorratStand(m, o([einnahme('2026-12-11', '08:00', 'mittel a')], [m], '2026-12-11'));
  check(st2.gezaehlt === 1, 'derselbe Schlüssel wie einnahmeSchluessel: „mittel a“ zählt mit');

  // Neue Packung: was noch da ist plus die Packung, ab jetzt gezählt.
  const neu = neuePackung(m, 30, o(e, [m], '2026-12-12'), new Date(2026, 11, 12, 21, 5).getTime());
  check(neu.stand === 38 && neu.seit === '2026-12-12T21:05' && neu.packung === 30, `＋ Neue Packung: 8 + 30 = 38 (${JSON.stringify(neu)})`);
  check(vorratStand({ ...m, vorrat: neu }, o(e, [m], '2026-12-12')).gezaehlt === 0, 'danach zählen nur spätere Einnahmen');
}

/* ---------- 3. Halbe am Tag, zwei Knöpfe, bei Bedarf ---------- */

{
  const m = { id: 'h', mittel: 'Mittel H', vorrat: { stand: 3, proTag: 0.5, seit: '2026-12-01T00:00' } };
  const e = [einnahme('2026-12-01', '08:00', 'Mittel H'), einnahme('2026-12-02', '08:00', 'Mittel H')];
  const st = vorratStand(m, o(e, [m], '2026-12-02'));
  check(st.rest === 2 && st.bis === '2026-12-06', `½ am Tag: 3 − 2 × ½ = 2, reicht 4 Tage (${st.rest}, ${st.bis})`);

  const morgens = { id: 'm1', mittel: 'Mittel K', vorrat: { stand: 20, proTag: 2, seit: '2026-12-01T00:00' } };
  const abends = { id: 'm2', mittel: 'Mittel K' };
  const e2 = [einnahme('2026-12-01', '08:00', 'Mittel K'), einnahme('2026-12-01', '20:00', 'Mittel K')];
  const st2 = vorratStand(morgens, o(e2, [morgens, abends], '2026-12-01'));
  check(st2.rest === 18, `zwei Knöpfe, 2 am Tag: je Einnahme 1 (${st2.rest})`);

  const bedarf = { id: 'b', mittel: 'Mittel B', vorrat: { stand: 12, proTag: 0, seit: '2026-12-01T00:00' } };
  const st3 = vorratStand(bedarf, o([einnahme('2026-12-02', '08:00', 'Mittel B')], [bedarf], '2026-12-05'));
  check(st3.beiBedarf && st3.rest === 12 && st3.bis === null && !st3.faellig, '0 am Tag = bei Bedarf: kein Zählen, keine Vorhersage');
  check(reichtText(st3, (d) => d, '2026-12-05') === '', 'bei Bedarf kein „reicht bis“');
  check(rezeptTag([bedarf], o([], [bedarf], '2026-12-05')) === null, 'bei Bedarf geht kein Tag an den Server');
}

/* ---------- 4. Telefon und Notrufnummern ---------- */

check(telLink('0761 192 40') === 'tel:076119240' && telLink('+49 30 1234-5') === 'tel:+493012345', `tel:-Links (${telLink('+49 30 1234-5')})`);
check(telSauber('0761/1234') === '0761/1234' && telSauber('ruf an') === '', 'Telefonnummern: nur Ziffern und Zeichen');
check(arztSauber({ id: 'p1', name: 'Praxis Beispiel', fach: 'Allgemeinmedizin', tel: 'abc' }).tel === '', 'kaputte Nummer wird leer');
check(JSON.stringify(NOTRUFE.map((n) => n.waehlen)) === JSON.stringify(['112', '116117', '08001110111']),
  'Notrufleiste: 112 · 116 117 · Telefonseelsorge 0800 111 0 111');
check(BUNDESLAENDER.length === 16, '16 Bundesländer');
check(giftnotrufVon('BY').waehlen === '08919240' && giftnotrufVon('NW').waehlen === '022819240'
  && giftnotrufVon('TH').waehlen === '0361730730' && giftnotrufVon('BE').waehlen === '03019240', 'Giftnotruf je Land');
check(giftnotrufVon(null) === null && giftnotrufVon('XX') === null, 'ohne Land kein Giftnotruf');

/* ---------- 5. Termine und Kalenderdatei ---------- */

const praxis = { id: 'p1', name: 'Praxis Beispiel', fach: 'Allgemeinmedizin', tel: '0123 456789', adresse: 'Musterweg 1', notiz: '' };
const termin = { id: 't1', am: '2026-12-22', um: '09:30', praxis: 'p1', anlass: 'Kontrolle' };
check(kommendeTermine([termin, { id: 't0', am: '2026-12-01', um: '', praxis: null, anlass: '' }], '2026-12-17').length === 1, 'vorbei: nicht mehr kommend');
check(baldigeTermine([termin], '2026-12-17')[0].tage === 5 && baldigeTermine([termin], '2026-12-01').length === 0, 'auf „Tag“ ab 14 Tagen vorher');
{
  const ics = terminIcs(termin, praxis, Date.UTC(2026, 11, 17, 10, 0));
  const zeilen = ics.split('\r\n');
  check(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.trimEnd().endsWith('END:VCALENDAR'), 'BEGIN:VCALENDAR … END:VCALENDAR mit CRLF');
  check(zeilen.includes('DTSTART:20261222T093000'), 'DTSTART in Ortszeit, ohne Z und ohne Zeitzone');
  check(zeilen.includes('UID:termin-t1@bodycheck.local'), 'UID aus der Kennung des Termins');
  check(ics.includes('BEGIN:VALARM') && zeilen.includes('TRIGGER:-P1D'), 'VALARM einen Tag vorher');
  check(zeilen.every((z) => Buffer.byteLength(z, 'utf8') <= 75), 'keine Zeile über 75 Bytes');
  const nochmal = terminIcs(termin, praxis, Date.UTC(2026, 11, 18, 10, 0));
  check(nochmal.split('\r\n').find((z) => z.startsWith('UID:')) === 'UID:termin-t1@bodycheck.local', 'UID bleibt beim zweiten Mal gleich');
  check(!/https?:/.test(ics), 'keine Adresse im Netz');
  check(terminIcsName(termin) === 'arzttermin-2026-12-22.ics', 'Dateiname');
  const ganzTag = terminIcs({ ...termin, um: '' }, null, 0);
  check(ganzTag.includes('DTSTART;VALUE=DATE:20261222'), 'ohne Uhrzeit: ganztägig');
}

/* ---------- 6. Bericht und PDF ---------- */

const leer = {
  eintraege: [], tage: {}, standardMittel: [], termine: [], aerzte: [], terminPlan: [], eigeneFragen: [],
};
const mitTermin = {
  ...leer,
  aerzte: [praxis],
  terminPlan: [termin],
  eigeneFragen: [
    { id: 'f1', text: 'Frage eins zum Termin?', erledigt: false, am: '2026-12-10' },
    { id: 'f2', text: 'Schon besprochen', erledigt: true, am: '2026-12-01' },
  ],
};
check(terminFuerBericht(leer, '2026-12-17') === null, 'ohne Termin und Fragen kein Abschnitt');
const info = terminFuerBericht(mitTermin, '2026-12-17');
check(info && info.termin.id === 't1' && info.fragen.length === 1 && info.praxis.name === 'Praxis Beispiel', 'nächster Termin und nur offene Fragen');
check(!arztBericht(leer, '2026-11-18', '2026-12-17').includes('TERMIN UND EIGENE FRAGEN'), 'Textbericht ohne Termin: kein Abschnitt');

const tb = {
  ...mitTermin,
  eintraege: [{ id: 'x', art: 'mahlzeit', am: '2026-12-15', um: '12:00', was: 'Suppe' }],
  tage: { '2026-12-15': { wohl: 3 } },
};
const textMit = arztBericht(tb, '2026-11-18', '2026-12-17');
check(textMit.includes('TERMIN UND EIGENE FRAGEN') && textMit.includes('Praxis: Praxis Beispiel') && textMit.includes('- Frage eins zum Termin?')
  && !textMit.includes('Schon besprochen'), 'Textbericht mit Termin: Abschnitt mit Praxis und offener Frage');
const daten = berichtPdfDaten(tb, '2026-11-18', '2026-12-17');
check(daten.termin && daten.termin.titel === 'TERMIN UND EIGENE FRAGEN', 'PDF-Daten: Abschnitt „Termin und eigene Fragen“');
const pdf = Buffer.from(berichtPdf(tb, '2026-11-18', '2026-12-17', { datum: new Date(2026, 11, 17) })).toString('latin1');
check(pdf.includes('(Termin und eigene Fragen) Tj') && pdf.includes('Frage eins zum Termin?'), 'im PDF: Überschrift und Frage');
const pdfLeer = Buffer.from(berichtPdf({ ...tb, terminPlan: [], eigeneFragen: [] }, '2026-11-18', '2026-12-17')).toString('latin1');
check(!pdfLeer.includes('Termin und eigene Fragen'), 'PDF ohne Termin und Fragen: kein Abschnitt');
check(!/\bnimm\b|empfohlen|hilft gegen/i.test(textMit.split('TERMIN UND EIGENE FRAGEN')[1] || ''), 'im Abschnitt keine Empfehlung');

ende();
