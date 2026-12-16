/*
 * Geführte Übungen unter „Ruhe“ außer dem Atmen – die Daten dazu, nicht der
 * Ablauf.
 *
 * Vier Übungen: Muskelentspannung, 5-4-3-2-1 Sinne, Körperreise und Wärme bei
 * Krämpfen. Jede ist eine Folge von Schritten mit Text und Dauer; js/app.js
 * zeigt sie nacheinander an und gibt bei jedem Wechsel einen leisen Ton
 * (js/klang.js), so wie bei der Atemübung (js/atem.js).
 *
 * Die Texte beschreiben, was man tut – sie versprechen keine Wirkung. Wo ein
 * Satz eine medizinische Aussage macht, steht die Quelle direkt daneben.
 * gesund.bund.de war beim Schreiben (16.12.2026) nicht erreichbar (503);
 * die Belege stammen deshalb von gesundheitsinformation.de (IQWiG) und aus
 * PubMed.
 *
 * Zur Muskelentspannung, die einzige der vier, zu der ein Satz über den
 * Nutzen dasteht (in RUHE unten, Feld `quelle`):
 *   gesundheitsinformation.de, Schlafstörungen (aktualisiert am 03.07.2024),
 *   Abschnitt Behandlung: „Zur Frage, was bei Schlafproblemen hilft, gibt es
 *   bislang kaum aussagekräftige Studien. Zu den häufig eingesetzten
 *   Maßnahmen und Hausmitteln gehören zum Beispiel: […] Entspannungstechniken
 *   wie progressive Muskelentspannung und autogenes Training."
 *
 * 5-4-3-2-1 und die Körperreise stehen ohne einen solchen Satz da: Für keine
 * der beiden wurde eine Quelle im Volltext gelesen, also beschreiben sie nur,
 * was man tut.
 *
 * Reine Daten und reine Funktionen, keine Abhängigkeiten.
 */

/** Wie lange die Wärme liegen bleiben kann – zur Wahl, in Minuten. */
export const WAERME_MINUTEN = [10, 20, 30];
export const WAERME_VORGABE = 20;

/*
 * Die Muskelgruppen der Muskelentspannung, in der Reihenfolge von den Händen
 * über das Gesicht zu den Füßen. Je Gruppe drei Schritte: ankündigen (7 s),
 * anspannen (6 s), lösen und nachspüren (25 s). Die Zeiten folgen dem Wunsch
 * „ungefähr 5–7 s anspannen, 20–30 s lösen".
 */
const MUSKELN = [
  { teil: 'die Hände', an: 'Mach beide Hände zu Fäusten … fest, aber so, dass es nicht wehtut … halten …' },
  { teil: 'die Oberarme', an: 'Beug die Arme und drück die Ellenbogen an den Körper … halten …' },
  { teil: 'die Stirn', an: 'Zieh die Augenbrauen hoch, so weit es geht … halten …' },
  { teil: 'Augen und Nase', an: 'Kneif die Augen zu und rümpf die Nase … halten …' },
  { teil: 'die Schultern', an: 'Zieh die Schultern hoch zu den Ohren … halten …' },
  { teil: 'der Rücken', an: 'Zieh die Schulterblätter sanft zueinander … halten …' },
  { teil: 'der Bauch', an: 'Mach den Bauch fest, als wolltest du ihn hart machen … halten …' },
  { teil: 'Po und Oberschenkel', an: 'Spann Po und Oberschenkel an … halten …' },
  { teil: 'die Unterschenkel', an: 'Zieh die Zehenspitzen zu dir heran … halten …' },
  { teil: 'die Füße', an: 'Krall die Zehen sanft ein … halten …' },
];

function muskelSchritte() {
  const s = [{
    art: 'hin',
    sek: 20,
    wort: 'Setz oder leg dich bequem hin … Du spannst gleich nacheinander Muskeln an '
      + 'und lässt sie wieder los. Spann nur so fest an, dass es nicht wehtut.',
  }];
  MUSKELN.forEach((m, i) => {
    s.push({ art: 'hin', sek: 7, wort: `${i ? 'Als Nächstes' : 'Zuerst'}: ${m.teil} …` });
    s.push({ art: 'an', sek: 6, wort: m.an });
    s.push({
      art: 'los',
      sek: 25,
      wort: 'Und loslassen … Spür nach, wie es sich dort jetzt anfühlt …',
    });
  });
  s.push({
    art: 'hin',
    sek: 30,
    wort: 'Bleib noch einen Moment so liegen oder sitzen … Spür den ganzen Körper … '
      + 'Dann reck dich langsam und öffne die Augen.',
  });
  return s;
}

function sinneSchritte() {
  return [
    {
      art: 'hin',
      sek: 15,
      wort: 'Setz oder stell dich bequem hin … Du gehst gleich der Reihe nach deine Sinne durch. '
        + 'Es gibt kein Richtig oder Falsch.',
    },
    { art: 'hin', sek: 40, wort: 'Schau dich um … Finde fünf Dinge, die du sehen kannst … Nenn sie leise für dich.' },
    { art: 'hin', sek: 35, wort: 'Hör hin … Finde vier Dinge, die du hören kannst … nah oder fern, laut oder leise.' },
    {
      art: 'hin',
      sek: 30,
      wort: 'Finde drei Dinge, die du spüren kannst … den Boden unter den Füßen, die Kleidung, die Luft auf der Haut …',
    },
    {
      art: 'hin',
      sek: 25,
      wort: 'Finde zwei Dinge, die du riechen kannst … Riechst du gerade nichts, denk an zwei Gerüche, die du magst.',
    },
    {
      art: 'hin',
      sek: 20,
      wort: 'Finde eine Sache, die du schmecken kannst … oder denk an einen Geschmack, den du magst.',
    },
    { art: 'hin', sek: 15, wort: 'Atme einmal ruhig aus … und komm mit deiner Aufmerksamkeit zurück in den Raum.' },
  ];
}

function koerperSchritte() {
  const teil = (sek, wort) => ({ art: 'hin', sek, wort });
  return [
    teil(25, 'Leg oder setz dich bequem hin … Schließ die Augen, wenn du magst. Du musst nichts verändern, '
      + 'nur wahrnehmen.'),
    teil(25, 'Spür, wie dein Atem kommt und geht … ganz von allein …'),
    teil(35, 'Geh mit der Aufmerksamkeit zu deinen Füßen … zu den Zehen, den Sohlen, den Fersen … '
      + 'Was spürst du dort? Wärme, Kühle, Kribbeln, oder auch gar nichts …'),
    teil(30, 'Wandere weiter zu den Unterschenkeln … zu den Waden und Schienbeinen …'),
    teil(20, 'Weiter zu den Knien …'),
    teil(30, 'Zu den Oberschenkeln … Spür, wo sie aufliegen …'),
    teil(30, 'Zum Becken und zum Po … zum Gewicht, das du an die Unterlage abgibst …'),
    teil(35, 'Zum Bauch … Spür, wie er sich beim Atmen hebt und senkt … Du musst nichts daran ändern …'),
    teil(30, 'Zur Brust … zum Brustkorb, der sich beim Atmen bewegt …'),
    teil(30, 'Zum Rücken … vom unteren Rücken bis hinauf zwischen die Schulterblätter …'),
    teil(30, 'Zu den Händen … zu den Fingern, den Handflächen, den Handrücken …'),
    teil(25, 'Zu den Armen … Unterarme, Ellenbogen, Oberarme …'),
    teil(35, 'Zu den Schultern und zum Nacken … Wandern die Gedanken, ist das in Ordnung … '
      + 'komm einfach wieder zurück …'),
    teil(35, 'Zum Gesicht … zu Kiefer, Mund, Wangen, Augen und Stirn …'),
    teil(25, 'Zum Kopf … bis ganz oben zum Scheitel …'),
    teil(35, 'Und jetzt der ganze Körper auf einmal … von den Füßen bis zum Kopf …'),
    teil(20, 'Beweg langsam Finger und Zehen … reck dich, wenn du magst … und öffne die Augen.'),
  ];
}

function waermeSchritte(minuten) {
  return [
    {
      art: 'hin',
      sek: 25,
      wort: 'Nimm die Wärmflasche oder das Wärmekissen … Fühl, ob es angenehm warm ist und nicht heiß … '
        + 'Leg ein Tuch zwischen Haut und Wärme.',
    },
    {
      art: 'hin',
      sek: 20,
      wort: 'Leg die Wärme auf den Unterbauch … mach es dir bequem und lass die Schultern sinken …',
    },
    {
      art: 'timer',
      sek: minuten * 60,
      wort: 'Die Wärme liegt … Wird es zu heiß, nimm sie gleich weg.',
    },
    {
      art: 'hin',
      sek: 20,
      wort: 'Die Zeit ist um … Nimm die Wärme weg und schau dir die Haut kurz an.',
    },
  ];
}

/*
 * Die Übungen. `minuten: true` heißt: Die Dauer wird gewählt (nur Wärme).
 * `hinweise` stehen vor dem Start da, nicht während der Übung – während sie
 * läuft, steht nur der Schritt auf dem Bildschirm.
 */
export const RUHE = [
  {
    id: 'muskel',
    name: 'Muskelentspannung',
    zweck: 'Anspannen und loslassen, Muskelgruppe für Muskelgruppe',
    beschreibung: 'Zehn Muskelgruppen nacheinander, von den Händen bis zu den Füßen: '
      + 'jeweils etwa sechs Sekunden anspannen, dann loslassen und nachspüren. '
      + 'Spann nur so fest an, dass es nicht wehtut. Tut eine Stelle weh oder ist verletzt, '
      + 'lass sie aus und bleib dort einfach ruhig.',
    // Beleg im Kopf dieser Datei: gesundheitsinformation.de, Schlafstörungen,
    // Stand 03.07.2024, Abschnitt Behandlung.
    quelle: 'Progressive Muskelentspannung zählt gesundheitsinformation.de zu den häufig eingesetzten '
      + 'Entspannungstechniken bei Schlafproblemen; aussagekräftige Studien dazu, was bei '
      + 'Schlafproblemen hilft, gibt es laut der Seite bislang kaum.',
    schritte: muskelSchritte,
  },
  {
    id: 'sinne',
    name: '5-4-3-2-1 Sinne',
    zweck: 'Die Sinne der Reihe nach durchgehen',
    beschreibung: 'Fünf Dinge sehen, vier hören, drei spüren, zwei riechen, eins schmecken. '
      + 'Geht im Sitzen, im Stehen und unterwegs, mit offenen Augen.',
    schritte: sinneSchritte,
  },
  {
    id: 'koerper',
    name: 'Körperreise',
    zweck: 'Die Aufmerksamkeit von den Füßen bis zum Kopf wandern lassen',
    beschreibung: 'Im Liegen oder Sitzen, Stück für Stück vom Fuß bis zum Scheitel. '
      + 'Du musst nichts verändern, nur wahrnehmen, was gerade da ist.',
    schritte: koerperSchritte,
  },
  {
    id: 'waerme',
    name: 'Wärme bei Krämpfen',
    zweck: 'Wärmflasche oder Wärmekissen auf den Unterbauch, mit Timer',
    beschreibung: 'Eine kurze Anleitung zum Auflegen, dann läuft der Timer. '
      + 'Ist die Zeit um, kommt ein Ton, damit die Wärme nicht unbemerkt liegen bleibt.',
    /*
     * Belege, Satz für Satz:
     *
     * „als wohltuend empfunden": gesundheitsinformation.de, Regelschmerzen
     * (aktualisiert am 22.03.2023), Leben und Alltag: „Warme Bäder,
     * Wärmflaschen und Saunagänge können als wohltuend empfunden werden."
     * Bewusst nicht übernommen: „Es gibt Hinweise aus Studien, dass
     * Wärmepflaster und Wärmegürtel Schmerzen während der Menstruation
     * lindern können" – das wäre eine Wirkaussage, und die Übung beschreibt
     * nur, was man tut.
     */
    quelle: 'Bei Regelschmerzen können Wärmflaschen und warme Bäder laut gesundheitsinformation.de '
      + 'als wohltuend empfunden werden.',
    hinweise: [
      /*
       * Begum et al., Burns 2019;45(4):974-982, PMID 30765161 (Abstract):
       * Wärmflaschen verursachen Verbrennungen „either by contact for
       * prolonged periods with the skin, or through the HWB leaking or
       * bursting". Chu et al., Burns 2024;50(9):107275, PMID 39343630
       * (Abstract): „scalds sustained when filling the bottle or scalds from
       * leaking or rupture". Milewski et al., Innov Surg Sci 2025,
       * PMID 42305647 (Abstract): 88 Fälle in Hannover 2014–2024, meist
       * zweitgradig, „most common on the lower trunk, thighs, and forearms".
       * Das Tuch dazwischen ist Anleitung, keine Aussage aus diesen Quellen.
       */
      'Nicht zu heiß, und immer ein Tuch zwischen Haut und Wärme. Verbrennungen durch Wärmflaschen '
        + 'kommen vor – durch langen Kontakt mit der Haut, beim Befüllen oder wenn sie ausläuft.',
      /*
       * Syras et al., Ann Burns Fire Disasters 2024;37(2):101-105,
       * PMID 38974786 (Abstract): „Loss of sensitivity in the operated area
       * is common after some plastic surgery procedures and promotes
       * accidental trauma" – drei drittgradige Verbrennungen unterhalb des
       * Nabels durch eine Wärmflasche bei herabgesetztem Gefühl.
       */
      'Nicht auf Stellen, an denen du wenig oder anders spürst als sonst, etwa nach einer Operation: '
        + 'Dort merkst du nicht rechtzeitig, wenn es zu heiß wird.',
      // Allgemeine Vorsicht, ohne Quelle – deshalb als „Zur Vorsicht".
      'Zur Vorsicht nicht auf entzündete, gereizte oder verletzte Haut.',
      /*
       * gesundheitsinformation.de, Regelschmerzen (22.03.2023), Einleitung:
       * „Sind die Schmerzen sehr stark, ist eine ärztliche Abklärung der
       * Ursache wichtig." und „Wenn die Schmerzen sehr stark sind oder mit
       * der Zeit immer stärker werden, ist es gut, mit der Frauenärztin
       * oder dem Frauenarzt zu sprechen." Der Halbsatz zu ungewohnten
       * Schmerzen ist allgemeine Vorsicht.
       */
      'Sind die Schmerzen sehr stark, werden sie mit der Zeit immer stärker oder sind sie anders als '
        + 'sonst, warte nicht ab, sondern lass die Ursache ärztlich abklären.',
    ],
    minuten: true,
    schritte: waermeSchritte,
  },
];

const RUHE_MAP = Object.fromEntries(RUHE.map((u) => [u.id, u]));

/** Die Übung zur Kennung – oder null, wenn es keine dieser vier ist (Atmen). */
export function ruheVon(id) {
  return RUHE_MAP[id] || null;
}

/** Nur die gültigen Minuten für die Wärme; alles andere wird die Vorgabe. */
export function waermeMinuten(n) {
  return WAERME_MINUTEN.includes(Number(n)) ? Number(n) : WAERME_VORGABE;
}

/**
 * Der Ablauf als flache Liste, ausgerollt wie in js/atem.js: jeder Schritt
 * mit seiner Nummer, der Gesamtzahl und der Zeit, die bis zu ihm vergangen
 * ist – damit sich der Fortschritt ohne Schleife anzeigen lässt.
 */
export function ruheAblauf(uebung, minuten) {
  const roh = uebung.schritte(waermeMinuten(minuten));
  let vorher = 0;
  return roh.map((s, i) => {
    const schritt = {
      nr: i + 1,
      von: roh.length,
      art: s.art,
      wort: s.wort,
      sek: s.sek,
      vorher,
      letzte: i === roh.length - 1,
    };
    vorher += s.sek;
    return schritt;
  });
}

/** Die ganze Übung, in Sekunden. */
export function ruheDauer(uebung, minuten) {
  return ruheAblauf(uebung, minuten).reduce((s, x) => s + x.sek, 0);
}

/** Verbleibende Zeit als „7:05" oder „42 s" – für die große Anzeige. */
export function restText(sekunden) {
  const s = Math.max(0, Math.ceil(sekunden));
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
