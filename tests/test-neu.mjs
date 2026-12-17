/*
 * Das Pop-up „Neu in Body Check“ (Fassung 38, js/neu.js).
 *
 * Geprüft wird: Es erscheint beim Öffnen eines Tagebuchs mit Einträgen und
 * nicht ohne – auch nicht nach der Begrüßung eines neuen Tagebuchs. Es ist
 * ein echter Dialog: Fokus drin und gefangen, alles dahinter inert, Escape
 * schließt. „Verstanden“ hält es weg, auch nach dem Neuladen, und die
 * Fassung steht im Gerätespeicher, nicht in der Sicherung. Eine künftige
 * Neuerung – nachgestellt, indem der Test js/neu.js mit einem Eintrag mehr
 * ausliefert – lässt es wieder erscheinen, mit nur dieser einen. Die
 * Knöpfe daneben führen zu „Ruhe“ und zur Karte „Erinnerungen“ unter
 * „Mehr“. Über einem offenen Bogen wartet es, und steht die Frage zum Teilen
 * als Pop-up da, kommt es erst nach ihr – nie zwei zugleich. Keine Anfrage
 * nach draußen.
 *
 * Alle anderen Tests belegen den Gerätespeicher vorab mit „schon gezeigt“
 * (tests/umgebung.mjs); dieser hier schaltet das ab.
 */
import { chromium } from 'playwright';
import {
  URL, EINZEL, KEY, HANDY, NEU_SCHLUESSEL, pruefer, vorTagen, neuNichtVorbelegen,
} from './umgebung.mjs';

neuNichtVorbelegen();
const { check, ende } = pruefer();
const browser = await chromium.launch();
// Ohne Service Worker: Sonst käme js/neu.js aus seinem Vorrat, an page.route vorbei.
const ctx = await browser.newContext({ viewport: HANDY, serviceWorkers: 'block' });
const page = await ctx.newPage();
const fehler = [];
page.on('pageerror', (e) => fehler.push(e.message));

const eigen = new global.URL(URL).origin;
const fremd = [];
ctx.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith(eigen) && !u.startsWith('data:') && !u.startsWith('blob:') && !u.startsWith('file:')) {
    fremd.push(`${r.method()} ${u}`);
  }
});

const MIT = {
  begruesst: true, tab: 'heute', tage: {},
  eintraege: [{ id: 'n1', art: 'essen', am: vorTagen(1), um: '12:30', was: 'Nudeln', zutaten: [] }],
};
const OHNE = { begruesst: true, tab: 'heute', tage: {}, eintraege: [] };

const pop = () => page.locator('#neu-dialog');
const sichtbar = async () => (await pop().count()) === 1 && pop().isVisible();
const gemerkt = () => page.evaluate((k) => localStorage.getItem(k), NEU_SCHLUESSEL);
const tab = () => page.evaluate(() => (document.querySelector('.tab.an') || {}).id || '');
const ruhig = () => page.waitForTimeout(250);

async function laden(zustand, { gezeigt = null, adresse = URL } = {}) {
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(([k, z, nk, g]) => {
    localStorage.clear();
    if (z) localStorage.setItem(k, JSON.stringify(z));
    if (g !== null) localStorage.setItem(nk, g);
  }, [KEY, zustand, NEU_SCHLUESSEL, gezeigt]);
  await page.goto(adresse, { waitUntil: 'networkidle' });
  await ruhig();
}

/* ---------- 1. Nicht ohne Einträge, nicht beim ersten Start ---------- */

await laden(OHNE);
check(!(await sichtbar()), 'ein Tagebuch ohne Einträge: kein Pop-up');

await laden(null);
check(await page.locator('.willkommen').count() === 1, 'erster Start: die Begrüßung steht da');
check(!(await sichtbar()), 'erster Start: kein Pop-up über der Begrüßung');
await page.locator('[data-act="los"]').click();
await ruhig();
check(!(await sichtbar()), 'nach „Anfangen“ auch nicht');
check(Number(await gemerkt()) === 43, `„Anfangen“ bei leerem Tagebuch merkt die neueste Fassung (${await gemerkt()})`);
await page.evaluate(([k, z]) => localStorage.setItem(k, JSON.stringify(z)), [KEY, MIT]);
await page.reload({ waitUntil: 'networkidle' });
await ruhig();
check(!(await sichtbar()), 'mit dem ersten Eintrag danach: kein Rückstau an Neuerungen');

/* ---------- 2. Mit Einträgen: alles ab der Fassung 33, die neueste zuerst ---------- */

await laden(MIT);
check(await sichtbar(), 'ein Tagebuch mit Einträgen, auf diesem Gerät noch nie gezeigt: das Pop-up erscheint');
check(await pop().getAttribute('role') === 'dialog' && await pop().getAttribute('aria-modal') === 'true',
  'mit role="dialog" und aria-modal');
check((await page.locator('#neu-titel').innerText()).trim() === 'Neu in Body Check', 'Überschrift „Neu in Body Check“');
const titel = await page.locator('.neu-punkt h3').allInnerTexts();
check(JSON.stringify(titel) === JSON.stringify([
  'Praxen, Vorrat, Termine, Notrufnummern', 'Der Bericht als PDF', 'Noch eine Einnahme? Alle X Tage. Wann und wobei.', 'Neue Farben', 'Mehr unter „Ruhe“', 'Erinnerungen zu den Mahlzeiten', 'Periodenkrämpfe', 'Schluckauf', 'Warnzeichen',
]), `alle neun Neuerungen ab v33, die neueste zuerst (${titel.join(' | ')})`);
const alles = (await pop().innerText()).replace(/\s+/g, ' ');
check(alles.includes('Notaufnahme oder 112') && alles.includes('Regelschmerz') && alles.includes('Home-Bildschirm'),
  'die Texte sagen, was sie sollen');
check(await page.locator('.neu-pop').count() === 1 && await page.locator('#view .neu-pop').count() === 0,
  'genau EIN Pop-up, außerhalb des Inhalts');
check(await page.locator('[data-act="neu-aktion"]').count() === 8,
  'acht Knöpfe neben den Neuerungen (drei für Fassung 43, Bericht, Alle X Tage, Farbe, Ruhe, Erinnerungen)');
check(await page.evaluate(() => document.activeElement && document.activeElement.id === 'neu-dialog'),
  'der Fokus steht im Dialog');
check(await page.evaluate(() => document.getElementById('view').inert && document.getElementById('tabbar').inert),
  'Inhalt und Reiter dahinter sind inert');

/* ---------- 3. Der Fokus bleibt drin ---------- */

let drin = true;
const besucht = new Set();
for (let i = 0; i < 10; i += 1) {
  await page.keyboard.press('Tab');
  const r = await page.evaluate(() => [
    !!document.activeElement.closest('#neu-dialog'), document.activeElement.textContent.trim(),
  ]);
  drin = drin && r[0];
  besucht.add(r[1]);
}
check(drin, 'Tab läuft nie aus dem Dialog heraus');
check(besucht.has('Verstanden') && besucht.has('Zu „Farbe“') && besucht.has('Zu „Ruhe“') && besucht.has('Zu den Erinnerungen'),
  `Tab erreicht jeden Knopf darin (${[...besucht].join(' | ')})`);
for (let i = 0; i < 8; i += 1) {
  await page.keyboard.press('Shift+Tab');
  drin = drin && await page.evaluate(() => !!document.activeElement.closest('#neu-dialog'));
}
check(drin, 'Shift+Tab auch nicht');

/* ---------- 4. „Verstanden“ hält es weg – auch nach dem Neuladen ---------- */

await page.locator('#neu-verstanden').click();
await ruhig();
check(!(await sichtbar()) && await page.locator('.neu-pop').count() === 0, '„Verstanden“ schließt das Pop-up');
check(await gemerkt() === '43', `und merkt die Fassung 43 im Gerätespeicher (${await gemerkt()})`);
check(await page.evaluate(() => !document.getElementById('view').inert), 'danach ist der Inhalt wieder bedienbar');
const sicherung = await page.evaluate(async () => (await import('/js/store.js')).alsJSON());
check(!sicherung.includes('bodycheck.neu') && !/neu.?gezeigt/i.test(sicherung),
  'die gemerkte Fassung steht nicht in der Sicherung');
await page.reload({ waitUntil: 'networkidle' });
await ruhig();
check(!(await sichtbar()), 'nach dem Neuladen kommt es nicht wieder');

/* ---------- 5. Eine künftige Neuerung: es kommt wieder, nur mit ihr ---------- */

await page.route('**/js/neu.js', async (route) => {
  const echt = await route.fetch();
  const text = (await echt.text()).replace('export const NEUERUNGEN = [', `export const NEUERUNGEN = [
  { fassung: 99, titel: 'Probe aus der Zukunft', text: 'Nur für den Test.' },`);
  await route.fulfill({ response: echt, body: text });
});
await page.reload({ waitUntil: 'networkidle' });
await ruhig();
check(await sichtbar(), 'mit einer neuen Neuerung erscheint das Pop-up wieder');
const nur = await page.locator('.neu-punkt h3').allInnerTexts();
check(nur.length === 1 && nur[0] === 'Probe aus der Zukunft', `und zeigt nur das Neue (${nur.join(' | ')})`);

/* ---------- 6. Escape schließt ---------- */

await page.keyboard.press('Escape');
await ruhig();
check(!(await sichtbar()), 'Escape schließt das Pop-up');
check(await gemerkt() === '99', `und merkt die Fassung wie „Verstanden“ (${await gemerkt()})`);
await page.reload({ waitUntil: 'networkidle' });
await ruhig();
check(!(await sichtbar()), 'danach auch nach dem Neuladen nicht mehr');
await page.unroute('**/js/neu.js');

/* ---------- 7. Die Knöpfe daneben führen hin ---------- */

await laden({ ...MIT, tab: 'verlauf' });
check(await sichtbar(), 'Pop-up auch auf einem anderen Reiter');
await page.locator('[data-act="neu-aktion"]', { hasText: 'Zu „Ruhe“' }).click();
await ruhig();
check(!(await sichtbar()), '„Zu „Ruhe““ schließt das Pop-up');
check(await tab() === 'tab-ruhe' && await page.locator('.ruhe-wahl').count() === 1,
  `und führt zum Reiter „Ruhe“ mit der Wahl der Übungen (${await tab()})`);
check(await gemerkt() === '43', `und merkt die Fassung (${await gemerkt()})`);

await laden(MIT);
await page.locator('[data-act="neu-aktion"]', { hasText: 'Zu den Erinnerungen' }).click();
await ruhig();
check(!(await sichtbar()) && await tab() === 'tab-mehr', `„Zu den Erinnerungen“ führt zu „Mehr“ (${await tab()})`);
const lage = await page.evaluate(() => {
  const k = document.getElementById('erinnern-karte');
  if (!k) return null;
  const r = k.getBoundingClientRect();
  const kopf = document.querySelector('.topbar').getBoundingClientRect().bottom;
  return { oben: Math.round(r.top), kopf: Math.round(kopf), hoehe: window.innerHeight, rollt: window.scrollY };
});
check(lage && lage.rollt > 0 && lage.oben >= lage.kopf - 1 && lage.oben < lage.hoehe / 2,
  `dort zur Karte „Erinnerungen“ gerollt, nicht hinter die Kopfleiste (${JSON.stringify(lage)})`);
check(await gemerkt() === '43', 'und die Fassung ist gemerkt');

// Fassung 40: „Neue Farben“ führt wie die Erinnerungen zu „Mehr“, an die Karte „Farbe“.
await laden(MIT);
check((await pop().innerText()).includes('Rosa ist jetzt hell'), 'die Neuerung der Fassung 40 sagt, dass Rosa jetzt hell ist');
await page.locator('[data-act="neu-aktion"]', { hasText: 'Zu „Farbe“' }).click();
await ruhig();
check(!(await sichtbar()) && await tab() === 'tab-mehr', `„Zu „Farbe““ führt zu „Mehr“ (${await tab()})`);
const farbe = await page.evaluate(() => {
  const k = document.getElementById('farbe-karte');
  if (!k) return null;
  const r = k.getBoundingClientRect();
  const kopf = document.querySelector('.topbar').getBoundingClientRect().bottom;
  return { oben: Math.round(r.top), kopf: Math.round(kopf), hoehe: window.innerHeight, rollt: window.scrollY };
});
check(farbe && farbe.rollt > 0 && farbe.oben >= farbe.kopf - 1 && farbe.oben < farbe.hoehe / 2,
  `dort zur Karte „Farbe“ gerollt, nicht hinter die Kopfleiste (${JSON.stringify(farbe)})`);

// Fassung 41: „Zu „Alle X Tage““ führt zu „Mehr“, an die neue Erinnerung in der Karte „Erinnerungen“.
await laden(MIT);
const v41 = (await pop().innerText()).replace(/\s+/g, ' ');
check(v41.includes('fragt Body Check vor dem Eintragen kurz nach') && v41.includes('alle X Tage')
  && v41.includes('nach dem Aufstehen, im Liegen oder bei Stress oder Panik'),
'die Neuerung der Fassung 41 nennt die Frage vor einer zweiten Einnahme, „Alle X Tage“ und die neuen Angaben');
await page.locator('[data-act="neu-aktion"]', { hasText: 'Zu „Alle X Tage“' }).click();
await ruhig();
check(!(await sichtbar()) && await tab() === 'tab-mehr', `„Zu „Alle X Tage““ führt zu „Mehr“ (${await tab()})`);
const iv = await page.evaluate(() => {
  const k = document.getElementById('intervall-teil');
  if (!k) return null;
  const r = k.getBoundingClientRect();
  return { oben: Math.round(r.top), hoehe: window.innerHeight, in: !!k.closest('#erinnern-karte') };
});
check(iv && iv.in && iv.oben >= 0 && iv.oben < iv.hoehe / 2, `dort zu „Alle X Tage“ gerollt (${JSON.stringify(iv)})`);

// Fassung 42: „Zum Bericht“ führt zu „Mehr“ und öffnet den Bericht, mit „Als PDF teilen“.
await laden(MIT);
const v42 = (await pop().innerText()).replace(/\s+/g, ' ');
check(v42.includes('Der Bericht als PDF') && v42.includes('Überblick mit Grafiken') && v42.includes('„Als PDF teilen“'),
  'die Neuerung der Fassung 42 nennt das PDF und den Knopf „Als PDF teilen“');
await page.locator('[data-act="neu-aktion"]', { hasText: 'Zum Bericht' }).click();
await ruhig();
check(!(await sichtbar()) && await tab() === 'tab-mehr', `„Zum Bericht“ führt zu „Mehr“ (${await tab()})`);
const arzt = await page.evaluate(() => {
  const k = document.getElementById('bericht-karte');
  if (!k) return null;
  const r = k.getBoundingClientRect();
  const kopf = document.querySelector('.topbar').getBoundingClientRect().bottom;
  return {
    oben: Math.round(r.top), kopf: Math.round(kopf), hoehe: window.innerHeight,
    pdf: !!k.querySelector('[data-act="bericht-pdf"]'),
    text: !!k.querySelector('textarea.bericht'),
  };
});
check(arzt && arzt.pdf && arzt.text && arzt.oben >= arzt.kopf - 1 && arzt.oben < arzt.hoehe / 2,
  `dort der Bericht geöffnet und hingerollt, mit „Als PDF teilen“ (${JSON.stringify(arzt)})`);

// Fassung 43: drei Knöpfe in einer Neuerung, jeder führt an seine Stelle unter „Mehr“.
for (const [knopfText, ziel] of [['Zu den Praxen', 'aerzte-teil'], ['Zu den Terminen', 'termin-plan'], ['Zum Giftnotruf', 'notruf-karte']]) {
  await laden(MIT);
  const v43 = (await pop().innerText()).replace(/\s+/g, ' ');
  check(v43.includes('Praxen, Vorrat, Termine, Notrufnummern') && v43.includes('Neues Rezept holen'),
    `die Neuerung der Fassung 43 nennt Praxen, Vorrat und Rezept (${knopfText})`);
  await page.locator('[data-act="neu-aktion"]', { hasText: knopfText }).click();
  await ruhig();
  const da = await page.evaluate((id) => {
    const k = document.getElementById(id);
    if (!k) return null;
    const r = k.getBoundingClientRect();
    return { oben: Math.round(r.top), hoehe: window.innerHeight, tab: document.querySelector('.tab.an').id };
  }, ziel);
  check(!(await sichtbar()) && da && da.tab === 'tab-mehr' && da.oben >= 0 && da.oben < da.hoehe / 2,
    `„${knopfText}“ führt zu „Mehr“ an #${ziel} (${JSON.stringify(da)})`);
}

/* ---------- 8. Über einem offenen Bogen wartet es ---------- */

await laden(MIT, { adresse: `${URL}?neu=essen` });
check(await page.locator('.bogen').count() === 1, 'über die Verknüpfung geöffnet: der Bogen steht offen');
check(!(await sichtbar()), 'solange der Bogen offen ist, kein Pop-up');
await page.keyboard.press('Escape');
await ruhig();
check(await page.locator('.bogen').count() === 0 && await sichtbar(), 'nach dem Schließen des Bogens erscheint es');
await page.locator('#neu-verstanden').click();
await ruhig();

/* ---------- 9. Die Frage zum Teilen geht vor, nie zwei Pop-ups zugleich ---------- */

const ctx2 = await browser.newContext({ viewport: HANDY });
await ctx2.addInitScript(() => {
  window.__einladungProbe = true;
  // Wie viele Pop-ups je zugleich standen – über jede Änderung hinweg.
  window.__popHoechst = 0;
  new MutationObserver(() => {
    window.__popHoechst = Math.max(window.__popHoechst, document.querySelectorAll('[aria-modal="true"]').length);
  }).observe(document, { childList: true, subtree: true });
});
ctx2.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith(eigen) && !u.startsWith('data:') && !u.startsWith('blob:')) fremd.push(`${r.method()} ${u}`);
});
const p2 = await ctx2.newPage();
p2.on('pageerror', (e) => fehler.push(e.message));
await p2.goto(URL, { waitUntil: 'networkidle' });
await p2.evaluate(([k, z]) => localStorage.setItem(k, JSON.stringify(z)), [KEY, MIT]);
await p2.reload({ waitUntil: 'networkidle' });
await p2.waitForTimeout(250);
check(await p2.locator('#teilen-dialog').count() === 1, 'die Einladung zum Teilen steht als Pop-up da');
check(await p2.locator('#neu-dialog').count() === 0, 'beim selben Öffnen kein Pop-up dazu');
await p2.locator('#teilen-spaeter').click();
await p2.waitForTimeout(700);
check(await p2.locator('#teilen-dialog').count() === 0 && await p2.locator('#neu-dialog').count() === 1,
  'nach „Später“ kommt „Neu“ gleich danach');
check(await p2.evaluate(() => document.activeElement && document.activeElement.id === 'neu-dialog'),
  'und hat den Fokus');
await p2.locator('#neu-verstanden').click();
await p2.waitForTimeout(250);
check(await p2.locator('.neu-pop').count() === 0, '„Verstanden“: kein Pop-up mehr');
check(await p2.evaluate(() => window.__popHoechst) === 1, 'nie zwei Pop-ups zugleich');
await p2.reload({ waitUntil: 'networkidle' });
await p2.waitForTimeout(250);
check(await p2.locator('#teilen-dialog').count() === 1 && await p2.locator('#neu-dialog').count() === 0,
  'beim nächsten Öffnen fragt das Teilen wieder, „Neu“ bleibt gelesen');
await ctx2.close();

/* ---------- 10. Die Ein-Datei-Fassung zeigt es genauso ---------- */

await page.goto(EINZEL);
await page.evaluate(([k, z, nk]) => {
  localStorage.clear(); localStorage.setItem(k, JSON.stringify(z)); localStorage.removeItem(nk);
}, [KEY, MIT, NEU_SCHLUESSEL]);
await page.reload();
await ruhig();
check(await sichtbar(), 'auch in dist/bauchbuch.html');
await page.locator('#neu-verstanden').click();
await ruhig();
check(!(await sichtbar()) && await gemerkt() === '43', 'und „Verstanden“ merkt es dort');

check(fremd.length === 0, `keine Anfrage nach draußen (${fremd.join(' | ')})`);
check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
await browser.close();
ende();
