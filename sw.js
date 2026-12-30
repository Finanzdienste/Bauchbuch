/*
 * Service Worker – macht die App ohne Netz benutzbar.
 *
 * Muss im Wurzelverzeichnis liegen: Der Geltungsbereich eines Service Workers
 * ist sein eigener Ordner, und von hier aus deckt er die gesamte App ab.
 *
 * Drei Strategien, je nach Art der Anfrage:
 *
 *   Die Fassung     (SHELL) Seite wie Skripte nur aus dem Vorrat dieser
 *                   Fassung. So startet die App auch bei schlechter
 *                   Verbindung sofort, und nie mischen sich zwei Fassungen.
 *                   Vom Netz nur, wenn der Vorrat weg ist.
 *
 *   Andere Seiten   erst Netz, bei Fehlschlag der Zwischenspeicher.
 *
 *   Alles andere    sofort aus dem Zwischenspeicher ausliefern und parallel im
 *                   Hintergrund erneuern.
 *
 * Bis zur Fassung 43 kam die Seite zuerst vom Netz, die Skripte aus dem
 * Vorrat, und jede Datei wurde nebenbei einzeln erneuert. Beim ersten Öffnen
 * nach einer Aktualisierung lief so die neue Seite mit den alten Skripten;
 * passte beides nicht zusammen, blieb die App stehen, bis man sie noch einmal
 * öffnete (README, „Seite und Code aus einer Fassung“).
 *
 * Was der Service Worker *nicht* tut: irgendetwas verschicken. Er holt nur die
 * eigenen Dateien und beantwortet Anfragen an dieselbe Adresse. Eintragungen
 * kommen hier nie vorbei – die stehen im localStorage und verlassen die Seite
 * nicht.
 *
 * VERSION bei jeder Änderung an den unten gelisteten Dateien hochzählen –
 * sie ist die Nummer, die unter „Mehr" steht und nach der man fragt. Dieselbe
 * Nummer steht als FASSUNG in js/neu.js und oben in index.html
 * (tests/test-stand.mjs vergleicht alle drei).
 *
 * Ankommen hängt aber nicht mehr an ihr. STAND ist ein Fingerabdruck über
 * alle Dateien in SHELL und wird von `python3 tools/build-single.py`
 * eingetragen, nie von Hand. Ändert sich irgendeine dieser Dateien, ändert
 * sich damit sw.js, und nur daran erkennt der Browser eine neue Fassung. Wer
 * den Bau vergisst, bekommt eine rote CI statt einer stillen alten App auf
 * dem Startbildschirm.
 */

const VERSION = 'v44';
const STAND = 'd4fb74535c87';
const CACHE = `bauchbuch-${VERSION}-${STAND}`;

const SHELL = [
  './',
  './index.html',
  './css/styles.css',
  './js/app.js',
  './js/datum.js',
  './js/text.js',
  './js/wasser.js',
  './js/daten.js',
  './js/chart.js',
  './js/praxis.js',
  './js/rezept.js',
  './js/store.js',
  './js/auswertung.js',
  './js/vergleich.js',
  './js/aktivitaet.js',
  './js/bericht.js',
  './js/pdf.js',
  './js/bericht-pdf.js',
  './js/mittel.js',
  './js/zusammen.js',
  './js/klang.js',
  './js/atem.js',
  './js/ruhe.js',
  './js/zyklus.js',
  './js/kopf.js',
  './js/bild.js',
  './js/rat.js',
  './js/stuhl.js',
  './js/adhs.js',
  './js/spannung.js',
  './js/kriterien.js',
  './js/versuch.js',
  './js/ansprechen.js',
  './js/luecken.js',
  './js/tresor.js',
  './js/briefkasten.js',
  './js/teilen.js',
  './js/erinnern.js',
  './js/neu.js',
  './js/kueche.js',
  './js/befunde.js',
  './js/unterleib.js',
  './js/schichten.js',
  './js/zeitprofil.js',
  './js/wechselwirkung.js',
  './js/lage.js',
  './js/zufall.js',
  './js/dosis.js',
  './js/gewicht.js',
  './js/provokation.js',
  './js/stufenplan.js',
  './js/anfang.js',
  './js/kalender.js',
  './js/wach.js',
  './icon.svg',
  './icon-192.png',
  './apple-touch-icon.png',
  './manifest.webmanifest',
];
/*
 * Die beiden großen Symbole (icon-512.png, icon-maskable-512.png) stehen mit
 * Absicht nicht in der Liste. Zusammen sind sie ein Drittel dessen, was bei
 * jeder neuen Fassung frisch geladen werden muss, und gebraucht werden sie
 * nur beim Installieren unter Android – mit Netz. Wer sie anfordert, bekommt
 * sie über den gewöhnlichen Weg unten und danach aus dem Vorrat.
 */

const GEHOERT_DAZU = new Set(SHELL.map((url) => new URL(url, self.location).href));

/* Darin steht die Fassung als Text; daran erkennt fuellen(), dass alles aus derselben Auslieferung ist. */
const MIT_FASSUNG = ['./', './index.html', './js/neu.js'];

/*
 * Ohne die übrigen Dateien startet die App nicht. Fehlt beim Einrichten einer
 * neuen Fassung auch nur eine davon, wird die ganze Fassung verworfen und
 * die alte bleibt – siehe 'install'. Symbole und Manifest dürfen fehlen.
 */
const VERZICHTBAR = /\.(png|svg|webmanifest)$/;

/*
 * Wie lange eine andere Seite als die App selbst (etwa dist/bauchbuch.html)
 * auf das Netz wartet, bevor der Vorrat antwortet.
 */
const NETZ_GEDULD_MS = 3500;

/**
 * Am Zwischenspeicher des Browsers vorbei laden.
 *
 * Das ist keine Feinheit: GitHub Pages schickt die Dateien mit einer
 * Haltbarkeit von zehn Minuten. Ein gewöhnliches fetch() bekommt dann die
 * *alte* Fassung aus dem Browser-Zwischenspeicher – und der Service Worker
 * legt sie als vermeintlich frisch in seinen eigenen. So kann eine neue
 * Fassung beliebig lange nicht ankommen, obwohl sie längst online steht.
 */
const frisch = (input) => {
  // Nach dem Fetch-Standard wirft das auch für Seitenanfragen nicht. Ein
  // Browser, der es doch tut, bekäme hier sonst gar keine Antwort – und die
  // App liefe ohne Netz nicht mehr an.
  try {
    return fetch(new Request(input, { cache: 'reload' }));
  } catch {
    return fetch(input);
  }
};

const gut = (res) => res && res.ok && !res.redirected && res.type === 'basic';

/*
 * Alles oder nichts.
 *
 * Hier wurde früher jede Datei einzeln geholt und ein Fehler geschluckt: Eine
 * fehlende Datei sollte nicht die ganze Installation scheitern lassen. Das
 * war richtig, solange eine neue Fassung erst beim nächsten Start kam. Seit
 * die App bei jeder Rückkehr nachsieht – auch im Keller, auch in der Bahn –,
 * wäre es gefährlich: Bricht dabei der Abruf eines Moduls ab, würde die neue
 * Fassung trotzdem aktiv, 'activate' räumt die alte weg, und ohne Netz bleibt
 * die App weiß. Jetzt verwirft eine unvollständige Fassung sich selbst; die
 * alte bleibt, und beim nächsten Nachsehen wird es erneut versucht. Dasselbe
 * gilt, wenn Seite oder Skripte noch zu einer anderen Fassung gehören, weil
 * die Auslieferung gerade läuft.
 *
 * Erst alles holen und prüfen, dann ablegen. Jede Datei wird gleich ganz
 * gelesen – eine ungelesene Antwort hält ihre Verbindung fest, und über
 * HTTP/1.1 hat der Browser nur sechs je Server; dann wartete das Einrichten
 * auf sich selbst.
 *
 * Verworfen wird aber nur ein Vorrat, den diese Installation selbst angelegt
 * hat. Trägt er denselben Namen wie der laufende, ist er der laufende – und
 * ihn zu löschen hieße, der App ohne Netz den Boden wegzuziehen.
 */
async function fuellen() {
  const dateien = (await Promise.all(SHELL.map(async (url) => {
    try {
      const res = await frisch(url);
      if (!gut(res)) throw new Error(`${url}: ${res ? res.status : 'keine Antwort'}`);
      return { url, art: res.headers.get('content-type') || '', inhalt: await res.arrayBuffer() };
    } catch (fehler) {
      if (VERZICHTBAR.test(url)) return null;
      throw fehler;
    }
  }))).filter(Boolean);
  const text = (url) => new TextDecoder().decode(dateien.find((d) => d.url === url).inhalt);
  if (!MIT_FASSUNG.every((url) => text(url).includes(`'${VERSION}'`))) throw new Error('zwei Fassungen gemischt');
  const schonDa = await caches.has(CACHE);
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(dateien.map((d) => cache.put(d.url, new Response(d.inhalt, { headers: { 'content-type': d.art } }))));
  } catch (fehler) {
    if (!schonDa) await caches.delete(CACHE);
    throw fehler;
  }
}

/*
 * Nur im Vorrat dieser Fassung nachsehen. caches.match() ohne Angabe
 * durchsucht *alle* – ein übrig gebliebener alter würde dann weiter alte
 * Dateien ausliefern. Und nie auf Verdacht öffnen: caches.open() legte einen
 * weggeräumten Vorrat leer wieder an, und er sähe aus, als wäre er da.
 */
const gespeichert = (was) => caches.has(CACHE)
  .then((da) => (da ? caches.open(CACHE).then((c) => c.match(was)) : undefined));

self.addEventListener('install', (event) => {
  event.waitUntil(fuellen().then(() => self.skipWaiting()));
});

/*
 * Welche Fassung läuft hier? Die Seite fragt das für die Anzeige unter
 * „Mehr" und um zu erkennen, dass eine neue übernommen hat.
 */
self.addEventListener('message', (event) => {
  const frage = event.data;
  if (!frage || frage.frage !== 'fassung') return;
  const antwort = { version: VERSION, stand: STAND };
  if (event.ports && event.ports[0]) event.ports[0].postMessage(antwort);
  else if (event.source) event.source.postMessage(antwort);
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Nur die eigenen alten Fassungen. Unter derselben Adresse können andere
      // Apps liegen; bis zur Fassung 43 räumte diese hier deren Vorräte mit weg.
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith('bauchbuch-') && k !== CACHE)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const seite = request.mode === 'navigate';
  const stueck = url.origin + url.pathname;

  // Die Fassung: Seite und Skripte aus demselben Vorrat. Bei einem Seitenaufruf
  // ist gleich, was hinter ? steht (die Verknüpfungen des Symbols, etwa
  // ?neu=essen); wer eine Datei mit ? holt, will sie frisch.
  if (GEHOERT_DAZU.has(stueck) && (seite || !url.search)) {
    event.respondWith(gespeichert(stueck).then((treffer) => treffer || frisch(request).then((res) => {
      // Der Vorrat ist weg (eine andere App unter derselben Adresse hat ihn
      // geräumt, oder der Browser brauchte Platz): beim Seitenaufruf neu füllen.
      if (seite && gut(res)) event.waitUntil(caches.has(CACHE).then((da) => (da ? null : fuellen())).catch(() => null));
      return res;
    })));
    return;
  }

  // Alles andere darf in den Vorrat dieser Fassung dazu – solange es ihn gibt.
  const ablegen = (res) => {
    if (gut(res)) {
      const kopie = res.clone();
      event.waitUntil(caches.has(CACHE)
        .then((da) => (da ? caches.open(CACHE).then((c) => c.put(request, kopie)) : null))
        .catch(() => null));
    }
    return res;
  };

  if (seite) {
    const netz = frisch(request).then(ablegen);
    const ausVorrat = () => gespeichert(request)
      .then((treffer) => treffer || gespeichert('./index.html'));

    /*
     * Erst das Netz – aber nicht beliebig lange. Antwortet es nicht binnen
     * NETZ_GEDULD_MS, antwortet der Vorrat; liegt dort nichts, wird weiter
     * auf das Netz gewartet. Was zuerst brauchbar da ist, gilt.
     */
    event.respondWith(new Promise((fertig) => {
      let beantwortet = false;
      const nimm = (res) => {
        if (beantwortet || !res) return;
        beantwortet = true;
        fertig(res);
      };
      const uhr = setTimeout(() => { ausVorrat().then(nimm); }, NETZ_GEDULD_MS);
      netz
        .then((res) => { clearTimeout(uhr); nimm(res); })
        .catch(() => {
          clearTimeout(uhr);
          ausVorrat().then((treffer) => nimm(treffer || Response.error()));
        });
    }));
    // Hat der Vorrat schneller geantwortet, läuft das Netz trotzdem zu Ende –
    // dann hat die nächste Seite den frischen Stand.
    event.waitUntil(netz.catch(() => null));
    return;
  }

  event.respondWith(gespeichert(request).then((treffer) => {
    const erneuern = frisch(request).then(ablegen);
    if (!treffer) return erneuern;
    event.waitUntil(erneuern.catch(() => null));
    return treffer;
  }));
});

/*
 * Erinnerungen zu den Mahlzeiten (Fassung 36, js/erinnern.js): Die Edge
 * Function bodycheck-erinnerung schickt einen allgemeinen Satz, hier wird er
 * angezeigt. Ein Tipp darauf öffnet die App.
 */
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { text: event.data ? event.data.text() : '' }; }
  if (!d || typeof d !== 'object') d = {};
  event.waitUntil(self.registration.showNotification(typeof d.titel === 'string' && d.titel ? d.titel : 'Body Check', {
    body: typeof d.text === 'string' && d.text ? d.text : 'Schon alles eingetragen?',
    tag: typeof d.tag === 'string' && d.tag ? d.tag : 'bodycheck',
    renotify: true,
    icon: './icon-192.png',
    badge: './icon-192.png',
    data: { url: './' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const basis = new URL('./', self.location.href).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((fenster) => {
    const offen = fenster.find((f) => f.url.startsWith(basis));
    return offen ? offen.focus() : self.clients.openWindow(basis);
  }));
});
