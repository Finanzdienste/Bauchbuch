/*
 * Die kurze Frage der Vertrauensperson (Fassung 45, kurzfrageHTML in
 * js/app.js, teilenAntworten in js/teilen.js).
 *
 * Geprüft wird, was die Zusage verlangt: Ohne veröffentlichte App (hier: ohne
 * window.__frageProbe) kommt keine Frage. Mit ihr steht sie beim Öffnen da –
 * über der Begrüßung eines leeren Tagebuchs ebenso wie über einem vollen –,
 * und vor dem Knopf geht nichts weg, auch nicht beim Antippen und Schreiben.
 * Nach „An … schicken“ genau ein POST an bodycheck_antworten mit genau sechs
 * Feldern, und kein Wort aus dem Tagebuch darin. „Später“ fragt beim nächsten
 * Öffnen wieder, „Lieber nicht antworten“ nie wieder. Ohne Netz wartet die
 * Antwort und geht beim nächsten Öffnen oder bei „online“ los; als
 * beantwortet gilt sie erst danach. Dazu die Knöpfe danach (Sicherung
 * einlesen, Erinnerungen, Teilen) und: nie zwei Pop-ups zugleich.
 *
 * Nichts davon erreicht hier jemanden: Jede fremde Anfrage wird abgefangen,
 * mitgeschrieben und beantwortet (oder abgebrochen, wenn „kein Netz“ ist).
 * Name und Kopplung kommen aus der Einladung in js/app.js, nicht aus diesem
 * Test.
 */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { URL, KEY, HANDY, NEU_SCHLUESSEL, ROOT, pruefer, vorTagen } from './umgebung.mjs';

const VERSION = (/const VERSION = '([^']+)'/.exec(readFileSync(`${ROOT}/sw.js`, 'utf8')) || [])[1];
const APP = readFileSync(`${ROOT}/js/app.js`, 'utf8');
const EIN_CODE = (/const EINLADUNG = '([A-Za-z0-9_-]+)';/.exec(APP) || [])[1];
const EIN = JSON.parse(Buffer.from(EIN_CODE, 'base64url').toString('utf8'));
const N = EIN.n;
const ZIEL = `https://${EIN.r}.supabase.co/rest/v1/rpc/bodycheck_antworten`;
const MERK = 'bodycheck.frage.wie-laeufts.v1';
const WARTET = 'bodycheck.frage.wie-laeufts.wartet.v1';
const GERAET = 'bauchbuch.teilen.geraet.v1';
const FELDER = ['p_antwort', 'p_fassung', 'p_frage', 'p_geraet', 'p_kopplung', 'p_text'];
const WAHL = [
  ['neues-handy', 'Neues Handy – die App ist noch nicht richtig eingerichtet'],
  ['vergessen', 'Ich vergesse das Eintragen oft'],
  ['umstaendlich', 'Eintragen ist mir zu umständlich'],
  ['gut', 'Mir geht’s gerade gut – ich trage nur ein, wenn was ist'],
  ['anderes', 'Etwas anderes'],
];

const { check, ende } = pruefer();
const browser = await chromium.launch();
const eigen = new global.URL(URL).origin;

// Ein Tagebuch mit Wörtern, die sonst nirgends vorkommen – keins davon darf
// in einer Antwort stehen.
const ZUSTAND = {
  begruesst: true,
  tab: 'heute',
  eintraege: [
    { id: 'e1', am: vorTagen(1), um: '08:00', art: 'essen', was: 'Quittengelee mit Kardamomzopf', portion: 'normal', zutaten: [] },
    { id: 'e2', am: vorTagen(2), um: '12:30', art: 'essen', was: 'Pastinakenmus', portion: 'normal', zutaten: [] },
    { id: 'e3', am: vorTagen(2), um: '19:00', art: 'essen', was: 'Buchweizenpfanne', portion: 'normal', zutaten: [], notiz: 'Leuchtturmnotiz' },
  ],
  tage: {},
};
// Eine Sicherung zum Einlesen auf dem „neuen Handy“: dasselbe Format wie „Als Datei sichern“.
const SICHERUNG = {
  begruesst: true,
  eintraege: [
    { id: 's1', am: vorTagen(3), um: '09:00', art: 'essen', was: 'Hirsebrei', portion: 'normal', zutaten: [] },
    { id: 's2', am: vorTagen(4), um: '13:00', art: 'essen', was: 'Linsensalat', portion: 'normal', zutaten: [] },
  ],
  tage: {},
};

/** Wie viele Dialoge je zugleich standen – über jede Änderung der Seite hinweg. */
const POP_ZAEHLER = () => {
  window.__popHoechst = 0;
  new MutationObserver(() => {
    window.__popHoechst = Math.max(window.__popHoechst, document.querySelectorAll('[aria-modal="true"]').length);
  }).observe(document, { childList: true, subtree: true });
};

/**
 * Ein frischer Browser. `probe`: wie in der veröffentlichten App. `zustand`:
 * das Tagebuch (null = leer, wie auf einem neuen Handy). `vorher`: weitere
 * Schlüssel im Gerätespeicher. netz.modus: 'an' (200, {"ok": true}), 'aus'
 * (abgebrochen) oder 'fehler' (500).
 */
async function neu({ probe = true, einladung = false, zustand = ZUSTAND, vorher = {} } = {}) {
  const ctx = await browser.newContext({ viewport: HANDY, serviceWorkers: 'block' });
  if (probe) await ctx.addInitScript(() => { window.__frageProbe = true; });
  if (einladung) await ctx.addInitScript(() => { window.__einladungProbe = true; });
  await ctx.addInitScript(POP_ZAEHLER);
  const page = await ctx.newPage();
  const fehler = [];
  const fremd = [];
  const netz = { modus: 'an' };
  page.on('pageerror', (e) => fehler.push(e.message));
  await page.route('**://**', (route) => {
    const r = route.request();
    if (r.url().startsWith(eigen)) return route.continue();
    fremd.push({ url: r.url(), methode: r.method(), rumpf: r.postData() || '', kopf: r.headers(), modus: netz.modus });
    if (netz.modus === 'aus') return route.abort('internetdisconnected');
    if (netz.modus === 'fehler') return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"voll"}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(([k, z, extra]) => {
    localStorage.clear();
    if (z) localStorage.setItem(k, JSON.stringify(z));
    Object.entries(extra).forEach(([a, b]) => localStorage.setItem(a, b));
  }, [KEY, zustand, vorher]);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  return { ctx, page, fehler, fremd, netz };
}

const frageSteht = async (page) => await page.locator('.neu-pop #kurzfrage-dialog').count() === 1
  && await page.locator('[aria-modal="true"]').count() === 1;
const frageWeg = async (page) => await page.locator('#kurzfrage-dialog').count() === 0;
const antworten = (fremd) => fremd.filter((f) => f.url === ZIEL);
const lies = (page, k) => page.evaluate((x) => localStorage.getItem(x), k);
const text = async (page, sel) => (await page.locator(sel).innerText()).replace(/\s+/g, ' ').trim();
// Kurz nach einem Wechsel im Pop-up zählt ein Tipp noch nicht (NACHTIPP_MS).
const nachWechsel = (page) => page.waitForTimeout(600);

/** Alle Texte aus dem Tagebuch im Speicher, die lang genug sind, um aufzufallen. */
async function tagebuchWoerter(page) {
  const roh = await lies(page, KEY);
  const woerter = new Set();
  const sammle = (x) => {
    if (typeof x === 'string') {
      if (x.length >= 6) woerter.add(x);
      x.split(/[^A-Za-zÄÖÜäöüß]+/).filter((w) => w.length >= 6).forEach((w) => woerter.add(w));
    } else if (x && typeof x === 'object') Object.values(x).forEach(sammle);
  };
  sammle(JSON.parse(roh || '{}'));
  return [...woerter];
}

async function waehlenUndSchicken(page, id, satz = '') {
  await page.locator(`#kurzfrage-dialog [data-act="kurzfrage-wahl"][data-id="${id}"]`).click();
  if (satz) await page.locator('#kurzfrageText').fill(satz);
  await page.locator('#kurzfrage-schicken').click();
  await page.waitForTimeout(500);
}

/* ---------- 1. Ohne die veröffentlichte App: keine Frage, kein Satz dazu ---------- */
{
  for (const zustand of [null, ZUSTAND]) {
    const { ctx, page, fremd, fehler } = await neu({ probe: false, zustand });
    await page.waitForTimeout(600);
    const wo = zustand ? 'volles Tagebuch' : 'leeres Tagebuch';
    check(await frageWeg(page) && await page.locator('.neu-pop').count() === 0,
      `ohne __frageProbe und nicht auf github.io (${wo}): keine Frage, kein Pop-up`);
    check(fremd.length === 0, `ohne Frage (${wo}): null Anfragen (${fremd.length})`);
    if (zustand) {
      await page.locator('[data-act="tab"][data-tab="mehr"]').click();
      await page.waitForTimeout(200);
      check(await page.locator('#kurzfrage-zusage').count() === 0,
        'ohne Frage: unter „Was diese App nicht tut“ kein Satz über Antworten (der Text bleibt wie im Gold)');
    }
    check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
    await ctx.close();
  }
}

/* ---------- 2. Ein neues Handy: die Frage über der Begrüßung, vorher geht nichts weg ---------- */
{
  const { ctx, page, fremd, fehler } = await neu({ zustand: null });
  check(await frageSteht(page), 'leeres Tagebuch: die Frage steht als einziges Pop-up da');
  check(await page.locator('#view [data-act="los"]').count() === 1,
    'dahinter die Begrüßung – die Frage wartet nicht auf „Anfangen“');
  const dlg = page.locator('#kurzfrage-dialog');
  check(await dlg.getAttribute('role') === 'dialog' && await dlg.getAttribute('aria-modal') === 'true'
    && await text(page, '#kurzfrage-titel') === `Kurze Frage von ${N}`,
  `mit role="dialog", aria-modal und der Überschrift „Kurze Frage von ${N}“ (Name aus der Einladung)`);
  check(await text(page, '#kurzfrage-frage')
    === `Wie läuft’s mit Body Check? Tipp an, was am ehesten passt. Deine Antwort geht nur an ${N} – dein Tagebuch nicht.`,
  'der Text der Frage');
  const knoepfe = await page.locator('#kurzfrage-dialog [data-act="kurzfrage-wahl"]').evaluateAll(
    (l) => l.map((b) => [b.dataset.id, b.innerText.trim(), b.getAttribute('aria-pressed')]),
  );
  check(JSON.stringify(knoepfe.map((k) => [k[0], k[1]])) === JSON.stringify(WAHL) && knoepfe.every((k) => k[2] === 'false'),
    `fünf Antworten mit festen Kennungen, keine vorgewählt (${JSON.stringify(knoepfe.map((k) => k[0]))})`);
  const hoehen = await page.locator('#kurzfrage-dialog [data-act="kurzfrage-wahl"]').evaluateAll(
    (l) => l.map((b) => b.getBoundingClientRect().height),
  );
  check(hoehen.every((h) => h >= 44), `große Tippflächen (${hoehen.map(Math.round).join(', ')} px)`);
  check(await text(page, 'label[for="kurzfrageText"]') === 'Magst du noch etwas dazu schreiben? (freiwillig)'
    && await page.locator('#kurzfrageText').getAttribute('maxlength') === '500'
    && await text(page, '#kurzfrage-zaehler') === '0 von 500 Zeichen',
  'ein freiwilliges Textfeld, höchstens 500 Zeichen, mit Zählung');
  check(await page.locator('#kurzfrage-schicken').isDisabled()
    && await text(page, '#kurzfrage-schicken') === `An ${N} schicken`
    && await text(page, '#kurzfrage-spaeter') === 'Später'
    && await text(page, '#kurzfrage-nie') === 'Lieber nicht antworten',
  `„An ${N} schicken“ (gesperrt, solange nichts gewählt ist), „Später“, „Lieber nicht antworten“`);
  check(await page.evaluate(() => document.getElementById('view').inert), 'die Begrüßung dahinter ist inert');

  await page.locator('[data-act="kurzfrage-wahl"][data-id="umstaendlich"]').click();
  await page.locator('[data-act="kurzfrage-wahl"][data-id="vergessen"]').click();
  const gewaehlt = await page.locator('[data-act="kurzfrage-wahl"][aria-pressed="true"]').evaluateAll((l) => l.map((b) => b.dataset.id));
  check(JSON.stringify(gewaehlt) === '["vergessen"]' && !(await page.locator('#kurzfrage-schicken').isDisabled()),
    'eine Wahl: genau eine angetippt, danach lässt sich schicken');
  await page.locator('#kurzfrageText').fill('Probesatz mit elf');
  check(await text(page, '#kurzfrage-zaehler') === '17 von 500 Zeichen', 'die Zählung läuft mit');
  await page.locator('#kurzfrageText').fill('x'.repeat(600));
  check((await page.locator('#kurzfrageText').inputValue()).length === 500, 'mehr als 500 Zeichen nimmt das Feld nicht');
  await page.locator('#kurzfrageText').fill('');
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(300);
  check(fremd.length === 0, `antippen, schreiben, „online“: vor dem Knopf null Anfragen (${fremd.length})`);
  check(await lies(page, MERK) === null && await lies(page, WARTET) === null, 'vor dem Knopf ist nichts gemerkt');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 3. Abschicken: genau ein POST, genau sechs Felder, kein Wort aus dem Tagebuch ---------- */
{
  const { ctx, page, fremd, fehler } = await neu();
  check(await frageSteht(page), 'volles Tagebuch: die Frage steht ebenso da');
  const woerter = await tagebuchWoerter(page);
  check(['Quittengelee', 'Kardamomzopf', 'Pastinakenmus', 'Leuchtturmnotiz'].every((w) => woerter.includes(w)),
    `Gegenprobe: die Wörter stehen im Tagebuch im Speicher (${woerter.length} Wörter)`);
  await waehlenUndSchicken(page, 'neues-handy', '   Bitte melde dich mal.  ');
  const a = antworten(fremd);
  check(fremd.length === 1 && a.length === 1 && a[0].methode === 'POST',
    `„An ${N} schicken“: genau ein POST, an bodycheck_antworten (${JSON.stringify(fremd.map((f) => f.url))})`);
  let rumpf = {};
  try { rumpf = JSON.parse(a[0].rumpf); } catch { /* bleibt leer */ }
  const geraet = await lies(page, GERAET);
  check(JSON.stringify(Object.keys(rumpf).sort()) === JSON.stringify(FELDER),
    `der Rumpf hat genau sechs Felder (${Object.keys(rumpf).join(', ')})`);
  check(rumpf.p_kopplung === EIN.c, 'p_kopplung ist die Kopplung aus der Einladung');
  check(/^[a-z0-9]{8,32}$/.test(rumpf.p_geraet || '') && rumpf.p_geraet === geraet,
    'p_geraet ist die Zufallskennung dieses Geräts');
  check(rumpf.p_frage === 'wie-laeufts' && rumpf.p_antwort === 'neues-handy', 'p_frage und die Kennung der Antwort');
  check(rumpf.p_text === 'Bitte melde dich mal.', `p_text ist der Satz, getrimmt (${JSON.stringify(rumpf.p_text)})`);
  check(rumpf.p_fassung === VERSION, `p_fassung ist die laufende Fassung (${rumpf.p_fassung})`);
  check(a[0].kopf.apikey === EIN.k && /application\/json/.test(a[0].kopf['content-type'] || ''),
    'mit dem öffentlichen Schlüssel aus der Einladung und als JSON');
  const drin = woerter.filter((w) => a[0].rumpf.includes(w));
  check(drin.length === 0, `kein Wort aus dem Tagebuch im Rumpf (${drin.join(', ')})`);
  check(await text(page, '#kurzfrage-danke') === `Danke! ${N} bekommt deine Antwort.`, 'danach: der Dank');
  check((await text(page, '#kurzfrage-dialog .kurzfrage-weiter')).startsWith(
    `So holst du dein Tagebuch aufs neue Handy: Auf dem alten Handy in Body Check unter „Mehr“ › „Sicherung“ eine Sicherung erstellen und per AirDrop hierher schicken – oder die Datei nehmen, die ${N} dir schickt. Dann hier:`,
  ) && await text(page, '#kurzfrage-sicherung') === 'Sicherung einlesen',
  'neues Handy: die Schritte und „Sicherung einlesen“');
  check(await text(page, '#kurzfrage-teilen') === `Tagebuch wieder mit ${N} teilen` && await text(page, '#kurzfrage-zu') === 'Schließen',
    `ohne Teilen auf diesem Gerät: „Tagebuch wieder mit ${N} teilen“, dann „Schließen“`);
  check(JSON.parse(await lies(page, MERK) || '{}').wie === 'beantwortet' && await lies(page, WARTET) === null,
    'angekommen: als beantwortet gemerkt, nichts wartet mehr');
  await nachWechsel(page);
  await page.locator('#kurzfrage-zu').click();
  await page.waitForTimeout(300);
  check(await frageWeg(page) && await page.evaluate(() => !document.getElementById('view').inert),
    '„Schließen“: das Pop-up ist zu, der Inhalt wieder bedienbar');
  check(await page.evaluate(() => window.__popHoechst) === 1, 'Frage und Dank: nie zwei Pop-ups zugleich');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  check(await frageWeg(page) && await page.evaluate(() => window.__popHoechst) === 0,
    'beantwortet: beim nächsten Öffnen keine Frage, kein Pop-up');
  check(fremd.length === 1, `und keine Anfrage mehr (${fremd.length})`);
  await page.locator('[data-act="tab"][data-tab="mehr"]').click();
  await page.waitForTimeout(200);
  check((await text(page, '#kurzfrage-zusage')).includes(`geht deine Antwort an ${N}`)
    && (await text(page, '#kurzfrage-zusage')).includes('Dein Tagebuch geht dabei nicht mit'),
  'unter „Was diese App nicht tut“ steht, dass die Antwort auf die Frage weggeht – und das Tagebuch nicht');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 4. Ohne Satz: p_text ist null; mit Teilen kein Knopf zum Teilen ---------- */
{
  const geteilt = JSON.stringify({ ...EIN, zuletzt: null, abdruck: '' });
  const { ctx, page, fremd, fehler } = await neu({ vorher: { 'bauchbuch.teilen.v1': geteilt } });
  check(await frageSteht(page), 'auch wer teilt, bekommt die Frage');
  const vorher = fremd.length;
  await waehlenUndSchicken(page, 'gut', '    ');
  const a = antworten(fremd);
  let rumpf = {};
  try { rumpf = JSON.parse(a[0].rumpf); } catch { /* bleibt leer */ }
  check(a.length === 1 && fremd.length === vorher + 1 && rumpf.p_antwort === 'gut' && rumpf.p_text === null,
    `nur Leerzeichen geschrieben: p_text ist null (${JSON.stringify(rumpf.p_text)})`);
  check(await page.locator('#kurzfrage-teilen').count() === 0 && await page.locator('#kurzfrage-sicherung, #kurzfrage-erinnern').count() === 0,
    'wer schon teilt und „gut“ antwortet, bekommt nur den Dank und „Schließen“');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 5. „Später“ und Escape: nichts geht weg, beim nächsten Öffnen wieder ---------- */
{
  const { ctx, page, fremd, fehler } = await neu();
  await page.locator('[data-act="kurzfrage-wahl"][data-id="anderes"]').click();
  await page.locator('#kurzfrageText').fill('Nur angefangen');
  await page.locator('#kurzfrage-spaeter').click();
  await page.waitForTimeout(400);
  check(await frageWeg(page) && fremd.length === 0, `„Später“: zu, und null Anfragen (${fremd.length})`);
  check(await lies(page, MERK) === null && await lies(page, WARTET) === null, '„Später“ merkt nichts');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  check(await frageSteht(page), '„Später“: beim nächsten Öffnen steht die Frage wieder da');
  check(await page.locator('[data-act="kurzfrage-wahl"][aria-pressed="true"]').count() === 0
    && await page.locator('#kurzfrageText').inputValue() === '', 'wieder leer, nichts vorgewählt');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check(await frageWeg(page) && fremd.length === 0, 'Escape schließt wie „Später“, ohne Anfrage');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  check(await frageSteht(page), 'nach Escape kommt sie beim nächsten Öffnen wieder');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 6. „Lieber nicht antworten“: nichts geht weg, nie wieder ---------- */
{
  const { ctx, page, fremd, fehler } = await neu({ zustand: null });
  await page.locator('#kurzfrage-nie').click();
  await page.waitForTimeout(300);
  check(await frageWeg(page) && fremd.length === 0, `„Lieber nicht antworten“: zu, null Anfragen (${fremd.length})`);
  check(JSON.parse(await lies(page, MERK) || '{}').wie === 'abgelehnt', 'gemerkt als abgelehnt');
  for (let i = 0; i < 2; i += 1) {
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
  }
  check(await frageWeg(page) && fremd.length === 0, 'danach nie wieder – auch nicht nach zweimal Öffnen');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 7. Ohne Netz: die Antwort wartet und geht bei „online“ los ---------- */
{
  const { ctx, page, fremd, netz, fehler } = await neu();
  netz.modus = 'aus';
  await waehlenUndSchicken(page, 'vergessen', 'Ohne Netz geschrieben');
  check(antworten(fremd).length === 1, 'ein Versuch nach dem Knopf');
  check(await text(page, '#kurzfrage-danke')
    === 'Danke! Gerade kein Netz – die Antwort geht los, sobald Body Check wieder online ist.',
  'ohne Netz: das sagt das Pop-up');
  const wartet = JSON.parse(await lies(page, WARTET) || '{}');
  check(wartet.antwort === 'vergessen' && wartet.text === 'Ohne Netz geschrieben' && await lies(page, MERK) === null,
    'die Antwort wartet im Gerätespeicher, beantwortet ist noch nichts');
  check(await page.locator('#kurzfrage-erinnern').count() === 1, 'die Knöpfe danach stehen trotzdem da');
  netz.modus = 'an';
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(500);
  const a = antworten(fremd);
  check(a.length === 2 && a[1].modus === 'an' && a[1].rumpf === a[0].rumpf,
    `„online“: derselbe Rumpf geht noch einmal los (${a.length} Versuche)`);
  check(await text(page, '#kurzfrage-danke') === `Danke! ${N} bekommt deine Antwort.`,
    'angekommen: das offene Pop-up sagt jetzt Danke');
  check(JSON.parse(await lies(page, MERK) || '{}').wie === 'beantwortet' && await lies(page, WARTET) === null,
    'erst jetzt gilt sie als beantwortet');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(300);
  check(antworten(fremd).length === 2, 'ein weiteres „online“ schickt nichts mehr');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 8. Serverfehler: die Antwort geht beim nächsten Öffnen los ---------- */
{
  const { ctx, page, fremd, netz, fehler } = await neu();
  netz.modus = 'fehler';
  await waehlenUndSchicken(page, 'umstaendlich');
  check((await text(page, '#kurzfrage-danke')).includes('Gerade kein Netz'), 'Serverfehler: wie ohne Netz');
  await nachWechsel(page);
  await page.locator('#kurzfrage-zu').click();
  await page.waitForTimeout(300);
  netz.modus = 'aus';
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  check(antworten(fremd).length === 2 && await frageWeg(page),
    'beim nächsten Öffnen, noch ohne Netz: ein neuer Versuch, und keine zweite Frage');
  check(await lies(page, WARTET) !== null && await lies(page, MERK) === null, 'die Antwort wartet weiter');
  netz.modus = 'an';
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const a = antworten(fremd);
  let rumpf = {};
  try { rumpf = JSON.parse(a[a.length - 1].rumpf); } catch { /* bleibt leer */ }
  check(a.length === 3 && rumpf.p_antwort === 'umstaendlich' && rumpf.p_text === null,
    `beim Öffnen mit Netz: angekommen (${a.length} Versuche)`);
  check(JSON.parse(await lies(page, MERK) || '{}').wie === 'beantwortet' && await lies(page, WARTET) === null,
    'danach beantwortet, nichts wartet mehr');
  check((await text(page, '#toast')).includes(`Deine Antwort ist bei ${N} angekommen.`), 'eine Meldung sagt es');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  check(antworten(fremd).length === 3 && await frageWeg(page), 'danach: keine Anfrage, keine Frage');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 9. Neues Handy: „Sicherung einlesen“ öffnet das Einlesen, wie unter „Mehr“ ---------- */
{
  const { ctx, page, fremd, fehler } = await neu({ zustand: null });
  await waehlenUndSchicken(page, 'neues-handy');
  await nachWechsel(page);
  const [waehler] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 3000 }).catch(() => null),
    page.locator('#kurzfrage-sicherung').click(),
  ]);
  check(!!waehler && await page.locator('input#sicherung-datei[type="file"]').count() === 1,
    '„Sicherung einlesen“ öffnet die Dateiauswahl des Einlesens (sicherungLaden)');
  if (waehler) {
    await waehler.setFiles({ name: 'body-check-sicherung.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(SICHERUNG)) });
    await page.waitForTimeout(600);
  }
  const s = JSON.parse(await lies(page, KEY) || '{}');
  check(s.begruesst === true && (s.eintraege || []).length === 2, `eingelesen wie unter „Mehr“: 2 Einträge (${(s.eintraege || []).length})`);
  check((await text(page, '#toast')).includes('2 Einträge eingelesen'), 'mit derselben Meldung wie dort');
  check(await frageSteht(page), 'das Pop-up bleibt stehen, bis es geschlossen wird');
  await page.locator('#kurzfrage-zu').click();
  await page.waitForTimeout(300);
  check(await frageWeg(page) && await page.locator('#tabbar').isVisible(), 'danach das Tagebuch, nicht mehr die Begrüßung');
  check(antworten(fremd).length === 1 && fremd.length === 1, `nur die eine Antwort ging weg (${fremd.length})`);
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 10. Vergessen: „Erinnerungen einschalten“ führt zu den Erinnerungen ---------- */
for (const zustand of [ZUSTAND, null]) {
  const { ctx, page, fremd, fehler } = await neu({ zustand, einladung: true });
  const wo = zustand ? 'volles Tagebuch' : 'neues Handy';
  await waehlenUndSchicken(page, 'vergessen');
  await nachWechsel(page);
  await page.locator('#kurzfrage-erinnern').click();
  await page.waitForTimeout(700);
  const lage = await page.evaluate(() => {
    const k = document.getElementById('erinnern-karte');
    return k ? Math.round(k.getBoundingClientRect().top) : null;
  });
  check(await frageWeg(page) && await page.locator('#tab-mehr[aria-selected="true"]').count() === 1
    && lage !== null && lage >= 0 && lage < 300,
  `${wo}: zu, „Mehr“ offen und die Karte „Erinnerungen“ oben im Bild (${lage})`);
  check(await page.locator('[aria-modal="true"]').count() === 0, `${wo}: kein anderes Pop-up schiebt sich davor`);
  check(antworten(fremd).length === 1 && fremd.length === 1, `${wo}: nur die Antwort ging weg (${fremd.length})`);
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 11. Wieder teilen: die Einladung mit ihrem eigenen Ja ---------- */
{
  const { ctx, page, fremd, fehler } = await neu();
  await waehlenUndSchicken(page, 'anderes', 'Teile gern wieder');
  await nachWechsel(page);
  await page.locator('#kurzfrage-teilen').click();
  await page.waitForTimeout(400);
  check(await frageWeg(page) && await page.locator('.neu-pop #teilen-dialog').count() === 1
    && await text(page, '#teilen-titel') === `Dein Tagebuch mit ${N} teilen?`,
  'an ihre Stelle tritt die Frage zum Teilen, mit dem Namen aus der Einladung');
  check(fremd.filter((f) => /bodycheck_melden/.test(f.url)).length === 0, 'vor ihrem Ja geht kein Tagebuch weg');
  await nachWechsel(page);
  await page.locator('#teilen-ja').click();
  await page.waitForTimeout(600);
  const melden = fremd.filter((f) => /bodycheck_melden/.test(f.url));
  check(melden.length === 1 && JSON.parse(melden[0].rumpf).p_kopplung === EIN.c,
    `erst nach „Ja, teilen“ der Stand, an dieselbe Kopplung (${melden.length})`);
  check(await page.evaluate(() => window.__popHoechst) === 1, 'nie zwei Pop-ups zugleich');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}
{
  // Auf einem neuen Handy, noch vor „Anfangen“: dieselbe Einladung, und „Nein“ heißt nichts.
  const { ctx, page, fremd, fehler } = await neu({ zustand: null });
  await waehlenUndSchicken(page, 'neues-handy');
  await nachWechsel(page);
  await page.locator('#kurzfrage-teilen').click();
  await page.waitForTimeout(400);
  check(await frageWeg(page) && await page.locator('.neu-pop #teilen-dialog').count() === 1,
    'neues Handy: auch von der Begrüßung aus kommt die Frage zum Teilen');
  await nachWechsel(page);
  await page.locator('#teilen-nein').click();
  await page.waitForTimeout(400);
  check(await page.locator('[aria-modal="true"]').count() === 0 && fremd.length === 1,
    `„Nein“: nichts geteilt, nur die Antwort ging weg (${fremd.length})`);
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 12. Die Reihenfolge: die Frage zuerst, die anderen danach, nie gestapelt ---------- */
{
  const { ctx, page, fremd, fehler } = await neu({ einladung: true, vorher: { [NEU_SCHLUESSEL]: '0' } });
  check(await frageSteht(page) && await page.locator('#teilen-dialog, #neu-dialog').count() === 0,
    'beim Öffnen mit Einladung und Neuerungen: zuerst nur die kurze Frage');
  await page.locator('#kurzfrage-spaeter').click();
  await page.waitForTimeout(400);
  check(await frageWeg(page) && await page.locator('.neu-pop #teilen-dialog').count() === 1,
    'nach „Später“ kommt die Einladung zum Teilen, wie bisher');
  await nachWechsel(page);
  await page.locator('#teilen-spaeter').click();
  await page.waitForTimeout(400);
  check(await page.locator('.neu-pop #neu-dialog').count() === 1, 'danach „Neu in Body Check“');
  check(await page.evaluate(() => window.__popHoechst) === 1, 'nie zwei Pop-ups zugleich');
  check(fremd.length === 0, `dabei null Anfragen (${fremd.length})`);
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 13. Der Fokus bleibt im Pop-up, auch im Textfeld ---------- */
{
  const { ctx, page, fehler } = await neu();
  await page.locator('[data-act="kurzfrage-wahl"][data-id="gut"]').click();
  await page.locator('#kurzfrageText').focus();
  let draussen = 0;
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    if (!(await page.evaluate(() => !!document.activeElement.closest('#kurzfrage-dialog')))) draussen += 1;
  }
  check(draussen === 0, `Tab bleibt im Pop-up (${draussen} Mal draußen)`);
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

await browser.close();
ende();
