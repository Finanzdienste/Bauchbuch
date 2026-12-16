/*
 * Die Farbschemas (Fassung 40): „Mehr“ › „Farbe“.
 *
 * Geprüft wird:
 *   * die Vorgabe ist das helle Rosa – ohne gespeichertes Schema und mit dem
 *     alten 'rosa', das bis zur Fassung 39 die Vorgabe war;
 *   * 'flieder', 'koralle' und 'salbei' bleiben dunkel, nur der Akzent anders;
 *   * der Wechsel in der Karte, samt Speicher, aria-pressed und meta
 *     theme-color;
 *   * der Kontrast der wichtigsten Paare, im Browser aus getComputedStyle
 *     gerechnet (WCAG 2.x): Schrift 4,5:1, Ränder von Feldern und Kästchen
 *     3:1 – in allen drei hellen Schemas;
 *   * Bildschirmfotos in Hell-Rosa bei 390×844 nach .testlauf/: Tag, Verlauf
 *     (Monatsraster), Muster, Ruhe, Mehr (an der Karte „Farbe“) und der
 *     Beschwerdebogen;
 *   * keine Anfrage nach draußen.
 */
import { chromium } from 'playwright';
import path from 'node:path';
import { URL, KEY, SHOT, pruefer } from './umgebung.mjs';
import { ansichtsZustand, UHR } from './gold/erzeugen.mjs';

const { check, ende } = pruefer();
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  timezoneId: UHR.zone,
  locale: 'de-DE',
});
const page = await ctx.newPage();
const fehler = [];
page.on('pageerror', (e) => fehler.push(e.message));
const eigen = new global.URL(URL).origin;
const fremd = [];
page.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith(eigen) && !u.startsWith('data:') && !u.startsWith('blob:')) fremd.push(`${r.method()} ${u}`);
});
await page.clock.setFixedTime(new Date(UHR.zeit));

const GRUND = ansichtsZustand();
delete GRUND.theme;

async function laden(zustand) {
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(([k, z]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(z)); }, [KEY, zustand]);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(200);
}

const thema = () => page.evaluate(() => document.documentElement.dataset.theme);
const grund = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const schema = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
const metaFarbe = () => page.evaluate(() => document.querySelector('meta[name="theme-color"]').content.toUpperCase());
const gespeichert = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).theme, KEY);

/* ---------- 1. Die Vorgabe ---------- */

await laden({ ...GRUND, tab: 'heute' });
check(await thema() === 'rosa-hell', `ohne gespeichertes Schema: helles Rosa (${await thema()})`);
check(await grund() === 'rgb(255, 241, 247)', `Grund #FFF1F7 (${await grund()})`);
check(await schema() === 'light', `color-scheme: light – Datums- und Uhrzeitfelder hell (${await schema()})`);
check(await metaFarbe() === '#FFF1F7', `meta theme-color folgt dem Grund (${await metaFarbe()})`);

await laden({ ...GRUND, theme: 'rosa' });
check(await thema() === 'rosa-hell' && await grund() === 'rgb(255, 241, 247)',
  `das alte 'rosa' (bis Fassung 39 die Vorgabe) zeigt jetzt das helle Rosa (${await thema()})`);
await laden({ ...GRUND, theme: 'gibtsnicht' });
check(await thema() === 'rosa-hell', 'ein unbekannter Wert ebenso');

/* ---------- 2. Alte Werte bleiben dunkel ---------- */

const ALT = { flieder: 'rgb(199, 155, 236)', koralle: 'rgb(255, 143, 122)', salbei: 'rgb(109, 191, 154)' };
for (const [id, akzent] of Object.entries(ALT)) {
  // eslint-disable-next-line no-await-in-loop
  await laden({ ...GRUND, theme: id });
  // eslint-disable-next-line no-await-in-loop
  const r = await page.evaluate(() => {
    const p = document.createElement('i');
    p.style.color = 'var(--accent)';
    document.body.append(p);
    const a = getComputedStyle(p).color;
    p.remove();
    return a;
  });
  check(await thema() === id && await grund() === 'rgb(20, 16, 19)' && await schema() === 'dark' && r === akzent,
    `'${id}' bleibt dunkel (#141013), Akzent wie bisher (${r})`);
  check(await metaFarbe() === '#141013', `und meta theme-color dunkel (${await metaFarbe()})`);
}

/* ---------- 3. Die Karte und der Wechsel ---------- */

await laden({ ...GRUND, tab: 'mehr' });
const karte = page.locator('#farbe-karte');
check(await karte.count() === 1, 'unter „Mehr“ steht die Karte „Farbe“');
const namen = (await karte.locator('.farbe-btn').allInnerTexts()).map((t) => t.trim());
check(JSON.stringify(namen) === JSON.stringify(['Rosa', 'Lila', 'Hell', 'Dunkel Rosé', 'Dunkel Flieder',
  'Dunkel Koralle', 'Dunkel Salbei']), `sieben Schemas in dieser Reihenfolge (${namen.join(' | ')})`);
check(await karte.locator('.farbprobe').count() === 7, 'jedes mit einem Farbmuster');
check(await karte.locator('.farbe-btn.an').innerText() === 'Rosa'
  && await karte.locator('[aria-pressed="true"]').count() === 1, 'gewählt ist „Rosa“, und nur das');

await karte.locator('.farbe-btn', { hasText: 'Lila' }).click();
await page.waitForTimeout(150);
check(await thema() === 'lila-hell' && await grund() === 'rgb(247, 240, 255)' && await gespeichert() === 'lila-hell',
  `„Lila“: hell, Grund #F7F0FF, gespeichert (${await gespeichert()})`);
check(await metaFarbe() === '#F7F0FF', `meta theme-color wechselt mit (${await metaFarbe()})`);
check(await page.locator('#farbe-karte .farbe-btn.an').innerText() === 'Lila', 'die Karte zeigt „Lila“ als gewählt');

await page.locator('#farbe-karte .farbe-btn', { hasText: 'Dunkel Rosé' }).click();
await page.waitForTimeout(150);
check(await thema() === 'rosa-dunkel' && await grund() === 'rgb(20, 16, 19)' && await schema() === 'dark'
  && await gespeichert() === 'rosa-dunkel', `„Dunkel Rosé“: das bisherige dunkle Rosé, gespeichert als 'rosa-dunkel' (${await gespeichert()})`);
await page.reload({ waitUntil: 'networkidle' });
check(await thema() === 'rosa-dunkel', 'und bleibt nach dem Neuladen dunkel');

await page.locator('#farbe-karte .farbe-btn', { hasText: /^Hell$/ }).click();
await page.waitForTimeout(150);
check(await thema() === 'hell' && await schema() === 'light', `„Hell“: neutral hell (${await grund()})`);

/* ---------- 4. Kontrast ---------- */

/*
 * Proben aus den echten Klassen der App, an <body> gehängt; gemessen wird
 * die berechnete Farbe. color-mix() kommt als color(srgb …) zurück.
 */
async function kontraste() {
  return page.evaluate(() => {
    const zahl = (s) => {
      const m = s.match(/^rgba?\(([^)]+)\)$/);
      if (m) return m[1].split(/[ ,/]+/).filter(Boolean).slice(0, 3).map(Number);
      const c = s.match(/^color\(srgb ([^)]+)\)$/);
      if (c) return c[1].split(/\s+/).slice(0, 3).map((x) => Number(x) * 255);
      throw new Error(`Farbe nicht lesbar: ${s}`);
    };
    const lum = (rgb) => {
      const [r, g, b] = rgb.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const k = (a, b) => { const x = lum(zahl(a)); const y = lum(zahl(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const probe = document.createElement('div');
    probe.innerHTML = `
      <div class="karte" id="p-karte"><p class="klein" id="p-klein">x</p>
        <input class="feld" id="p-feld"><button class="btn btn-primary" id="p-primary">x</button>
        <button class="btn btn-danger" id="p-danger">x</button><span class="haken" id="p-haken">✓</span>
        <button class="marke" id="p-marke">x</button><button class="link-knopf" id="p-link">x</button></div>
      <div class="karte karte-warn" id="p-warn"><h3 id="p-warn-h">x</h3><p class="klein" id="p-warn-k">x</p></div>
      <div class="stufe s-hoch an" id="p-stufe">9</div><div class="stufe s-tief an" id="p-stufe-t">2</div>
      <button class="rfeld f-gut" id="p-r1">1</button><button class="rfeld f-leicht" id="p-r2">2</button>
      <button class="rfeld f-mittel" id="p-r3">3</button><button class="rfeld f-schlecht" id="p-r4">4</button>
      <button class="rfeld" id="p-r0">5</button>
      <div class="toast" id="p-toast"><button class="toast-knopf" id="p-toast-k">x</button></div>`;
    document.body.append(probe);
    const cs = (id) => getComputedStyle(document.getElementById(id));
    const body = getComputedStyle(document.body).backgroundColor;
    const karte = cs('p-karte').backgroundColor;
    const raus = {
      'Text auf Grund': k(getComputedStyle(document.body).color, body),
      'Text auf Karte': k(cs('p-karte').color, karte),
      'Gedämpft auf Karte': k(cs('p-klein').color, karte),
      'Gedämpft auf Fläche 2': k(cs('p-klein').color, cs('p-marke').backgroundColor),
      'Text auf Marke (Fläche 2)': k(cs('p-marke').color, cs('p-marke').backgroundColor),
      'Akzent als Schrift auf Karte': k(cs('p-link').color, karte),
      'Schrift auf Hauptknopf': k(cs('p-primary').color, cs('p-primary').backgroundColor),
      'Rot als Schrift (Löschen)': k(cs('p-danger').color, karte),
      'Warnkarte: Überschrift': k(cs('p-warn-h').color, cs('p-warn').backgroundColor),
      'Warnkarte: gedämpft': k(cs('p-warn-k').color, cs('p-warn').backgroundColor),
      'Skala: Schrift auf Rot': k(cs('p-stufe').color, cs('p-stufe').backgroundColor),
      'Skala: Schrift auf Akzent': k(cs('p-stufe-t').color, cs('p-stufe-t').backgroundColor),
      'Raster gut': k(cs('p-r1').color, cs('p-r1').backgroundColor),
      'Raster leicht': k(cs('p-r2').color, cs('p-r2').backgroundColor),
      'Raster mittel': k(cs('p-r3').color, cs('p-r3').backgroundColor),
      'Raster schlecht': k(cs('p-r4').color, cs('p-r4').backgroundColor),
      'Raster leer': k(cs('p-r0').color, cs('p-r0').backgroundColor),
      'Meldung': k(cs('p-toast').color, cs('p-toast').backgroundColor),
      'Meldung: Knopf': k(cs('p-toast-k').color, cs('p-toast').backgroundColor),
      'Rand Eingabefeld auf Karte': k(cs('p-feld').borderTopColor, karte),
      'Rand Eingabefeld auf Grund': k(cs('p-feld').borderTopColor, body),
      'Rand Kästchen auf Karte': k(cs('p-haken').borderTopColor, karte),
    };
    probe.remove();
    return raus;
  });
}

const RAND = /^Rand /;
const gemessen = {};
for (const id of ['rosa-hell', 'lila-hell', 'hell']) {
  // eslint-disable-next-line no-await-in-loop
  await laden({ ...GRUND, theme: id });
  // eslint-disable-next-line no-await-in-loop
  const werte = await kontraste();
  gemessen[id] = werte;
  const zuWenig = Object.entries(werte).filter(([n, v]) => v < (RAND.test(n) ? 3 : 4.5));
  const liste = Object.entries(werte).map(([n, v]) => `${n} ${v.toFixed(2).replace('.', ',')}`).join(' · ');
  check(zuWenig.length === 0, `${id}: jedes Paar mindestens WCAG AA – ${liste}`);
}
// Die Ampel: im Raster bleiben die vier Stufen voneinander verschieden.
await laden({ ...GRUND, theme: 'rosa-hell' });
const raster = await page.evaluate(() => {
  const d = document.createElement('div');
  d.innerHTML = ['f-gut', 'f-leicht', 'f-mittel', 'f-schlecht'].map((c) => `<button class="rfeld ${c}"></button>`).join('');
  document.body.append(d);
  const f = [...d.children].map((b) => getComputedStyle(b).backgroundColor);
  d.remove();
  return f;
});
check(new Set(raster).size === 4, `im Monatsraster vier verschiedene Füllungen (${raster.join(' | ')})`);
console.log(`Gemessen: ${JSON.stringify(gemessen, (k, v) => (typeof v === 'number' ? Number(v.toFixed(2)) : v))}`);

/* ---------- 5. Bildschirmfotos in Hell-Rosa ---------- */

const bild = (name) => path.join(SHOT, `farbe-rosa-hell-${name}-390.png`);
const fotos = [];
await laden({ ...GRUND, tab: 'heute' });
await page.screenshot({ path: bild('tag') });
fotos.push(bild('tag'));
for (const tab of ['verlauf', 'muster', 'ruhe']) {
  // eslint-disable-next-line no-await-in-loop
  await page.locator(`[data-act="tab"][data-tab="${tab}"]`).click();
  // eslint-disable-next-line no-await-in-loop
  await page.waitForTimeout(300);
  // Im Verlauf das Monatsraster in die Mitte – dort steht die Ampel.
  // eslint-disable-next-line no-await-in-loop
  if (tab === 'verlauf') await page.evaluate(() => document.querySelector('.raster').scrollIntoView({ block: 'center' }));
  // eslint-disable-next-line no-await-in-loop
  await page.screenshot({ path: bild(tab) });
  fotos.push(bild(tab));
}
await page.locator('[data-act="tab"][data-tab="mehr"]').click();
await page.waitForTimeout(300);
await page.locator('#farbe-karte').scrollIntoViewIfNeeded();
await page.evaluate(() => document.getElementById('farbe-karte').scrollIntoView({ block: 'start' }));
await page.waitForTimeout(100);
await page.screenshot({ path: bild('mehr') });
fotos.push(bild('mehr'));
await page.locator('[data-act="tab"][data-tab="heute"]').click();
await page.waitForTimeout(200);
await page.locator('[data-act="neu"][data-art="beschwerde"]').click();
await page.waitForTimeout(300);
await page.locator('.stufe[data-n="6"]').click();
await page.waitForTimeout(100);
await page.screenshot({ path: bild('beschwerde') });
fotos.push(bild('beschwerde'));
check(await page.locator('.bogen').count() === 1, 'der Beschwerdebogen steht offen');
check(fotos.length === 6, `Bildschirmfotos in Hell-Rosa: ${fotos.join(', ')}`);

check(fremd.length === 0, `keine Anfrage nach draußen${fremd.length ? `: ${fremd.slice(0, 3).join(', ')}` : ''}`);
check(fehler.length === 0, `keine Fehler in der Seite${fehler.length ? `: ${fehler.join(' | ')}` : ''}`);
await browser.close();
ende();
