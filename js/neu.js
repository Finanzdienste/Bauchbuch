/*
 * „Neu in Body Check“ – was eine neue Fassung mitbringt, als Liste.
 *
 * Beim Öffnen zeigt die App EIN Pop-up mit allen Neuerungen, die auf diesem
 * Gerät noch nicht gezeigt wurden, die neueste zuerst (siehe neuUngezeigt()
 * und js/app.js, „Neu in Body Check“). So muss niemand per Nachricht
 * erklären, was dazugekommen ist.
 *
 * EINE NEUE FASSUNG BRINGT ETWAS MIT? Dann oben in NEUERUNGEN genau einen
 * Eintrag ergänzen – sonst nichts:
 *
 *     { fassung: 39, titel: 'Kurz, was es ist',
 *       text: 'Ein, zwei Sätze in du-Form: was du wo findest. Ohne Wirkversprechen.',
 *       aktion: { knopf: 'Zu „Mehr“', reiter: 'mehr', ziel: 'irgendeine-id' } },
 *
 *   fassung  die Nummer der Fassung (wie VERSION in sw.js, ohne „v“). Das
 *            Pop-up zeigt alles, was größer ist als die zuletzt gezeigte.
 *   titel    Überschrift der Neuerung, als reiner Text.
 *   text     ein, zwei kurze Sätze, als reiner Text (wird maskiert).
 *   aktion   freiwillig: ein Knopf daneben, der dorthin führt. `reiter` ist
 *            einer der Reiter (heute, verlauf, muster, ruhe, ideen, mehr),
 *            `ziel` freiwillig die id eines Elements dort, zu dem gerollt
 *            wird. Der Knopf schließt das Pop-up und merkt die Fassung wie
 *            „Verstanden“. Mit `bericht: true` öffnet er dort zuerst den
 *            Bericht (Fassung 42), wie „Seit dem …“ oder „Letzte 30 Tage“.
 *   aktionen freiwillig statt `aktion`: mehrere solche Knöpfe nebeneinander
 *            (Fassung 43).
 *
 * Gemerkt wird die zuletzt gezeigte Fassung im Gerätespeicher unter einem
 * eigenen Schlüssel, getrennt vom Tagebuch: Sie gehört zu diesem Gerät, nicht
 * zu den Einträgen, und zieht deshalb mit keiner Sicherung um. Der Schlüssel
 * beginnt bewusst nicht mit „bauchbuch.“ – „Tagebuch löschen“ räumt alles
 * mit diesem Anfang weg, und was auf diesem Gerät schon gezeigt wurde, ist
 * auch danach gezeigt.
 *
 * Ein Gerät, auf dem das Pop-up noch nie lief, sieht alle Einträge der Liste
 * (sie beginnt mit der Fassung 33). Ein neues Tagebuch sieht es nie: Dort
 * erklärt die Begrüßung alles, und „Anfangen“ merkt die neueste Fassung.
 *
 * Nichts hier geht ins Netz.
 */

/** Die Neuerungen, die neueste oben. Neue Fassungen ergänzen hier einen Eintrag. */
export const NEUERUNGEN = [
  {
    fassung: 43,
    titel: 'Praxen, Vorrat, Termine, Notrufnummern',
    text: 'Unter „Mehr“ › „Meine Mittel“ legst du Praxen mit Telefonnummer an; beim Mittel steht dann, '
      + 'wer es verschreibt, mit „📞 Anrufen“. Trägst du ein, wie viele noch da sind, zählt die App mit '
      + 'und sagt eine Woche vorher auf „Tag“: Neues Rezept holen. Kommende Arzttermine mit eigenen '
      + 'Fragen stehen unter „Arzttermine“, auf Wunsch im Kalender. Und oben auf „Tag“ die Notrufnummern.',
    aktionen: [
      { knopf: 'Zu den Praxen', reiter: 'mehr', ziel: 'aerzte-teil' },
      { knopf: 'Zu den Terminen', reiter: 'mehr', ziel: 'termin-plan' },
      { knopf: 'Zum Giftnotruf', reiter: 'mehr', ziel: 'notruf-karte' },
    ],
  },
  {
    fassung: 42,
    titel: 'Der Bericht als PDF',
    text: 'Den Bericht unter „Mehr“ › „Für den Arzttermin“ gibt es jetzt auch als PDF: '
      + 'vorne ein Überblick mit Grafiken, danach Mittel, Mahlzeiten und jeder Tag als Tabelle. '
      + '„Als PDF teilen“ schickt ihn per Mail oder Nachricht oder legt ihn in „Dateien“.',
    aktion: { knopf: 'Zum Bericht', reiter: 'mehr', ziel: 'bericht-karte', bericht: true },
  },
  {
    fassung: 41,
    titel: 'Noch eine Einnahme? Alle X Tage. Wann und wobei.',
    text: 'Steht ein Mittel an dem Tag schon, fragt Body Check vor dem Eintragen kurz nach. '
      + 'Unter „Mehr“ › „Erinnerungen“ gibt es jetzt eine eigene Erinnerung alle X Tage, '
      + 'etwa an eine Spritze. Und bei Beschwerden kannst du angeben, ob sie nach dem '
      + 'Aufstehen, im Liegen oder bei Stress oder Panik kamen.',
    aktion: { knopf: 'Zu „Alle X Tage“', reiter: 'mehr', ziel: 'intervall-teil' },
  },
  {
    fassung: 40,
    titel: 'Neue Farben',
    text: 'Rosa ist jetzt hell. Unter „Mehr“ › „Farbe“ gibt es weitere Farbschemas: '
      + 'Lila, ein neutrales Hell und die dunklen wie bisher.',
    aktion: { knopf: 'Zu „Farbe“', reiter: 'mehr', ziel: 'farbe-karte' },
  },
  {
    fassung: 37,
    titel: 'Mehr unter „Ruhe“',
    text: 'Neben dem Atmen findest du unter „Ruhe“ jetzt vier geführte Übungen: '
      + 'Muskelentspannung, 5-4-3-2-1 Sinne, Körperreise und Wärme bei Krämpfen. '
      + 'Oben im Reiter wählst du, welche.',
    aktion: { knopf: 'Zu „Ruhe“', reiter: 'ruhe' },
  },
  {
    fassung: 36,
    titel: 'Erinnerungen zu den Mahlzeiten',
    text: 'Wenn du magst, erinnert dich Body Check an eine Mahlzeit, die noch nicht '
      + 'eingetragen ist. Einschalten kannst du das unter „Mehr“ › „Erinnerungen“. '
      + 'Auf dem iPhone geht das nur in der App vom Home-Bildschirm.',
    aktion: { knopf: 'Zu den Erinnerungen', reiter: 'mehr', ziel: 'erinnern-karte' },
  },
  {
    fassung: 35,
    titel: 'Periodenkrämpfe',
    text: 'Im Beschwerdebogen steht jetzt „Sind es Periodenkrämpfe?“. Was du dort '
      + 'einträgst, zählt als Regelschmerz und nicht als Bauchbeschwerde – so wird '
      + 'es keinem Essen zugerechnet.',
  },
  {
    fassung: 34,
    titel: 'Schluckauf',
    text: 'Schluckauf kannst du jetzt als Beschwerde eintragen.',
  },
  {
    fassung: 33,
    titel: 'Warnzeichen',
    text: 'Bei Brustschmerz und anderen Notfallzeichen sagt die App jetzt überall: '
      + 'nicht auf einen Termin warten – Notaufnahme oder 112.',
  },
];

/*
 * Die laufende Fassung, wie VERSION in sw.js (Fassung 43). Der Service Worker
 * nennt sie auch, aber erst, wenn er läuft – ohne ihn (Einzeldatei, gesperrte
 * Service Worker) und beim allerersten Öffnen gäbe es sonst keine. Beim Teilen
 * geht sie mit (js/app.js, teilenSenden). tests/test-stand.mjs prüft, dass sie
 * gleich VERSION ist; wer VERSION hochzählt, zählt sie mit – und die Nummer
 * oben in index.html. Passt eine der drei nicht, richtet der Service Worker die
 * neue Fassung nicht ein (Fassung 44, sw.js, fuellen()).
 */
export const FASSUNG = 'v45';

/** Unter diesem Schlüssel steht im Gerätespeicher die zuletzt gezeigte Fassung. */
export const NEU_SCHLUESSEL = 'bodycheck.neu.gezeigt.v1';

/** Die neueste Fassung in der Liste – 0, wenn sie leer ist. */
export function neuNeueste(liste = NEUERUNGEN) {
  return liste.reduce((m, x) => Math.max(m, Number(x.fassung) || 0), 0);
}

/**
 * Was nach der Fassung `gezeigt` dazugekommen ist, die neueste zuerst.
 * `gezeigt` 0 heißt: hier lief das Pop-up noch nie – dann alles.
 */
export function neuUngezeigt(gezeigt, liste = NEUERUNGEN) {
  const ab = Number(gezeigt) || 0;
  return liste
    .filter((x) => (Number(x.fassung) || 0) > ab)
    .sort((a, b) => b.fassung - a.fassung);
}

/** Die zuletzt gezeigte Fassung auf diesem Gerät, 0 wenn noch keine. */
export function neuGezeigtLesen() {
  try {
    const n = Number(localStorage.getItem(NEU_SCHLUESSEL));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

/** Merkt `fassung` als gezeigt – nie rückwärts. Ohne Speicher eben nicht. */
export function neuGezeigtMerken(fassung) {
  const f = Math.max(Number(fassung) || 0, neuGezeigtLesen());
  if (!f) return;
  try { localStorage.setItem(NEU_SCHLUESSEL, String(f)); } catch { /* voll oder gesperrt */ }
}
