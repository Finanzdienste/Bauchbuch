/*
 * Seite und Code kommen immer aus derselben Fassung (Fassung 44). Was geprüft
 * wird und warum, steht in update-probe.mjs; hier nur, was an dieser App
 * besonders ist. README „Seite und Code aus einer Fassung“.
 *
 * Wann die App für eine neue Fassung neu lädt und wann nicht, prüft
 * test-auffrischen.mjs; dass sie ohne hochgezählte VERSION ankommt,
 * test-nachschub.mjs. Am Ende steht hier noch, dass ein Aufräumen die Vorräte
 * anderer Apps unter derselben Adresse in Ruhe lässt.
 */
import { chromium } from 'playwright';
import { ROOT, KEY, HANDY, pruefer, vorTagen } from './umgebung.mjs';
import { starte } from './server.mjs';
import { appKopie, aendern, kopieServer, standNeu, frage, warteBis } from './vorrat.mjs';
import { OHNE_DRAUSSEN, updateProbe } from './update-probe.mjs';

const { check, ende } = pruefer();
const browser = await chromium.launch(OHNE_DRAUSSEN);
await updateProbe({
  browser, check, starte, port: 8176, projekt: ROOT,
  teile: ['index.html', 'sw.js', 'manifest.webmanifest', 'js', 'css', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'],
  vorrat: 'bauchbuch-v',
  code: 'js/neu.js',
  // Worker alter Bauart gab es bis zur Fassung 43. Ihr js/neu.js nannte die
  // Fassung schon, die Seite noch nicht, und das Skript oben in index.html
  // liest alles unter 44 als „alt“. Als alte Bauart stellt die Probe die
  // Fassung davor nach – seit der 45 selbst 44 oder höher, und das läse das
  // Skript als Code neuer Bauart, den es mit einem Worker alter Bauart nie
  // gab. Deshalb steht die Fassung dort unlesbar wie in Code, der noch keine
  // nannte: Für das Skript ist beides „alt“.
  schonImCode: false,
  // Hier hinein zeichnet der Code jeden Reiter – die Seite bringt nur den Notausgang mit.
  element: { id: 'view', in: ['index.html', 'js/app.js'] },
  // Der Worker bis zur Fassung 43 legte neue Dateien nebenbei einzeln in seinen Vorrat.
  erneuern: true,
  // Symbole und Manifest dürfen fehlen, die Stile nicht.
  fehlt: 'css/styles.css',
  // Ein Eintrag im Tagebuch, keine Idee: Offene Ideen schickt die App bei jedem Start ab.
  eintragen: (s) => s.evaluate(([k, am]) => localStorage.setItem(k, JSON.stringify({ begruesst: true, tab: 'heute', eintraege: [{ id: 'probe', art: 'essen', am, um: '08:00', was: 'bleibt', portion: 'normal', zutaten: [] }] })), [KEY, vorTagen(0)]),
  nochDa: (s) => s.evaluate((k) => (localStorage.getItem(k) || '').includes('bleibt'), KEY),
});

/* ---------- Eine neue Fassung räumt nur die eigenen Vorräte weg ---------- */

const ordner = appKopie('fremde-vorraete');
const kopie = await kopieServer(ordner, 8177);
const ctx = await browser.newContext({ viewport: HANDY });
const page = await ctx.newPage();
await page.goto(kopie.adresse);
await warteBis(page, () => !!navigator.serviceWorker.controller);
await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ begruesst: true, tab: 'heute' })), KEY);
await page.evaluate(() => caches.open('andere-app-v1').then((c) => c.put('./probe', new Response('da'))));
await page.reload();
aendern(ordner, 'js/app.js', "{ id: 'heute', name: 'Tag'", "{ id: 'heute', name: 'NEUFASSUNG'");
const stand = standNeu(ordner);
await page.reload();
const da = await warteBis(page, (s) => caches.keys().then((k) => k.filter((n) => n.startsWith('bauchbuch-')).join().endsWith(`-${s}`)
  && document.querySelector('#tabbar').textContent.includes('NEUFASSUNG')), stand);
const vorraete = await frage(page, () => caches.keys());
check(da && vorraete.length === 2 && vorraete.includes('andere-app-v1'), `nach dem Update ist der eigene alte Vorrat weg, der einer anderen App steht noch da (${vorraete.join(', ')})`);

await browser.close();
await kopie.zu();
ende();
