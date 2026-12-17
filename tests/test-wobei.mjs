/*
 * Wann und wobei (Fassung 41): Im Beschwerdebogen „Wann?“ mit „nach dem
 * Aufstehen“ und „im Liegen“ und „Dabei?“ mit „Stress oder Panik“ – freiwillig
 * und mehrfach wählbar. Unter „Muster“ werden sie nur gezählt.
 *
 * Geprüft wird: die Auswahl im Bogen, was gespeichert wird (auch beim Ändern
 * und Abwählen), die Zeile im Tagesstrang, die Karte „Wann und wobei“ mit
 * Anzahl und Anteil ab der ersten Angabe – und dass ein Tagebuch ohne diese
 * Angaben unter „Muster“ genau so aussieht wie vorher, Zahl für Zahl.
 */
import { chromium } from 'playwright';
import { URL, KEY, pruefer, vorTagen } from './umgebung.mjs';
import { beschwerdeUmstaende } from '../js/auswertung.js';
import { BESCHWERDE_UMSTAENDE, BESCHWERDE_WANN, TAGESFRAGEN, UMSTAND_IDS } from '../js/daten.js';

const { check, ende } = pruefer();

/* ---------- 1. Die Rechnung ---------- */

const b = (id, am, extra = {}) => ({ id, art: 'beschwerde', am, um: '09:00', staerke: 4, arten: ['druck'], ...extra });
check(beschwerdeUmstaende([b('a', '2026-12-01'), b('b', '2026-12-02')]) === null, 'ohne jede Angabe: nichts');
const z = beschwerdeUmstaende([
  b('alt', '2026-11-20'), // vor der ersten Angabe: zählt nicht mit
  b('a', '2026-12-01', { wann: ['aufstehen'] }),
  b('b', '2026-12-02', { wann: ['aufstehen', 'liegen'], umstaende: ['stress'] }),
  b('c', '2026-12-03'),
  b('d', '2026-12-04', { umstaende: ['stress'] }),
  { id: 'e', art: 'essen', am: '2026-12-02', um: '08:00', was: 'x', zutaten: [] },
]);
const zahl = (id) => z.zeilen.find((x) => x.id === id);
check(z.seit === '2026-12-01' && z.basis === 4, `gezählt ab der ersten Angabe: vier Beschwerden (${z.seit}, ${z.basis})`);
check(zahl('aufstehen').anzahl === 2 && zahl('aufstehen').anteil === 0.5 && zahl('liegen').anzahl === 1 && zahl('stress').anzahl === 2,
  'nach dem Aufstehen 2 von 4, im Liegen 1, Stress oder Panik 2');
check(BESCHWERDE_UMSTAENDE[0].id === 'stress' && TAGESFRAGEN.some((f) => f.id === 'stress' && f.name === 'Anspannung'),
  '„Stress oder Panik“ trägt die Kennung der Tagesfrage „Anspannung“');
check(!UMSTAND_IDS.includes('stress') && !UMSTAND_IDS.includes('liegen') && !UMSTAND_IDS.includes('aufstehen'),
  'kein Umstand einer Mahlzeit: nichts davon geht in die Auslöserbilanz');
check(BESCHWERDE_WANN.map((w) => w.name).join('|') === 'nach dem Aufstehen|im Liegen', 'die zwei Angaben unter „Wann?“');

/* ---------- 2. Im Bogen ---------- */

const browser = await chromium.launch();
const eigen = new global.URL(URL).origin;
const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const fehler = [];
const fremd = [];
page.on('pageerror', (e) => fehler.push(e.message));
await page.route('**://**', (route) => {
  if (route.request().url().startsWith(eigen)) return route.continue();
  fremd.push(route.request().url());
  return route.abort();
});
const kurz = (ms = 200) => page.waitForTimeout(ms);
const speicher = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const reiter = async (t) => { await page.locator(`[data-act="tab"][data-tab="${t}"]`).click(); await kurz(300); };

// Ein Tagebuch mit Mahlzeiten und Beschwerden über drei Wochen – ohne die neuen Angaben.
const e = [];
for (let i = 21; i >= 1; i -= 1) {
  const am = vorTagen(i);
  e.push({ id: `m${i}`, art: 'essen', am, um: '12:00', was: 'Mittag', portion: 'normal', zutaten: [{ id: i % 2 ? 'kaffee' : 'milch', rolle: 'haupt' }] });
  if (i % 3 === 0) e.push(b(`b${i}`, am, { um: '13:30', staerke: 3 + (i % 4) }));
}
await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate(([k, x]) => localStorage.setItem(k, JSON.stringify({ begruesst: true, tab: 'muster', eintraege: x, tage: {} })), [KEY, e]);
await page.reload({ waitUntil: 'networkidle' });
await kurz(400);
const musterVorher = await page.locator('#view').innerText();
check(await page.locator('.karte-wobei').count() === 0 && !musterVorher.includes('Wann und wobei'),
  'ohne Angaben: keine Karte „Wann und wobei“');

await reiter('heute');
await page.locator('[data-act="neu"][data-art="beschwerde"]').click();
await kurz();
const wann = page.locator('[data-act="beschwerdewann"]');
const dabei = page.locator('[data-act="beschwerdeumstand"]');
check(await wann.count() === 2 && await dabei.count() === 1
  && (await wann.allInnerTexts()).map((t) => t.trim()).join('|') === 'nach dem Aufstehen|im Liegen'
  && (await dabei.innerText()).trim() === 'Stress oder Panik',
'im Bogen: „Wann?“ mit zwei Angaben, „Dabei?“ mit „Stress oder Panik“');
check(await page.locator('.bogen .feld-name', { hasText: 'Wann?' }).innerText().then((t) => t.includes('freiwillig')),
  'als freiwillig und mehrfach gekennzeichnet');
await page.locator('.stufe[data-n="5"]').click();
await page.locator('[data-act="beschwerdewann"][data-id="aufstehen"]').click();
await page.locator('[data-act="beschwerdewann"][data-id="liegen"]').click();
await page.locator('[data-act="beschwerdeumstand"][data-id="stress"]').click();
await kurz();
check(await page.locator('[data-act="beschwerdewann"][data-id="aufstehen"]').getAttribute('aria-pressed') === 'true'
  && await page.locator('[data-act="beschwerdewann"][data-id="liegen"]').getAttribute('aria-pressed') === 'true',
'beide Angaben unter „Wann?“ zugleich gewählt');
await page.locator('[data-act="bogen-speichern"]').click();
await kurz(300);
let s = await speicher();
const neu = s.eintraege.find((x) => x.art === 'beschwerde' && x.am === vorTagen(0));
check(neu && JSON.stringify(neu.wann) === '["aufstehen","liegen"]' && JSON.stringify(neu.umstaende) === '["stress"]',
  `gespeichert als wann und umstaende (${neu && JSON.stringify([neu.wann, neu.umstaende])})`);
const zeile = await page.locator('.strang-zeile.z-beschwerde').first().innerText();
check(zeile.includes('nach dem Aufstehen, im Liegen, Stress oder Panik'), `die Zeile nennt die Angaben (${zeile.replace(/\s+/g, ' ')})`);

// Ändern: eine Angabe abwählen.
await page.locator('.strang-zeile.z-beschwerde [data-act="bearbeiten"]').first().click();
await kurz();
await page.locator('[data-act="beschwerdewann"][data-id="liegen"]').click();
await page.locator('[data-act="bogen-speichern"]').click();
await kurz(300);
s = await speicher();
const geaendert = s.eintraege.find((x) => x.id === neu.id);
check(JSON.stringify(geaendert.wann) === '["aufstehen"]' && JSON.stringify(geaendert.umstaende) === '["stress"]',
  'beim Ändern lässt sich eine Angabe abwählen');

// Eine zweite Beschwerde ohne Angabe.
await page.locator('[data-act="neu"][data-art="beschwerde"]').click();
await kurz();
await page.locator('.stufe[data-n="3"]').click();
await page.locator('[data-act="bogen-speichern"]').click();
await kurz(300);

/* ---------- 3. Unter „Muster“ ---------- */

await reiter('muster');
const karte = page.locator('.karte-wobei');
check(await karte.count() === 1, 'mit einer Angabe: die Karte „Wann und wobei“');
const k = (await karte.innerText()).replace(/\s+/g, ' ');
check(k.includes('Nach dem Aufstehen 1 von 2 · 50 %') && k.includes('Im Liegen 0 von 2 · 0 %') && k.includes('Stress oder Panik 1 von 2 · 50 %'),
  `Anzahl und Anteil, ab der ersten Angabe (${k.slice(0, 160)})`);
check(k.includes('nicht woran es liegt') && !/Reflux|Ursache ist|deutet auf|spricht für/.test(k), 'nur gezählt, ohne Schluss auf eine Ursache');
// Alles andere unter „Muster“ wie ohne die Angaben: dasselbe Tagebuch ohne wann und
// umstaende ergibt Zeichen für Zeichen denselben Text – nur die Karte fehlt.
const ohneKarte = () => page.evaluate(() => {
  const v = document.getElementById('view').cloneNode(true);
  v.querySelectorAll('.karte-wobei').forEach((x) => x.remove());
  return v.innerText;
});
const mit = await ohneKarte();
await page.evaluate((key) => {
  const st = JSON.parse(localStorage.getItem(key));
  st.eintraege = st.eintraege.map(({ wann, umstaende, ...rest }) => rest);
  localStorage.setItem(key, JSON.stringify(st));
}, KEY);
await page.reload({ waitUntil: 'networkidle' });
await kurz(400);
check(await karte.count() === 0 && (await ohneKarte()) === mit,
  'dasselbe Tagebuch ohne die Angaben: unter „Muster“ derselbe Text, nur ohne die Karte');
const breit = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
check(breit[0] <= breit[1], `bei 320 Pixeln nichts über den Rand (${breit.join('/')})`);

check(fremd.length === 0, `keine Anfrage nach draußen (${fremd.length})`);
check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
await browser.close();
ende();
