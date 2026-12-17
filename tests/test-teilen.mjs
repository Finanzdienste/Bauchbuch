/*
 * Teilen mit einer Vertrauensperson (js/teilen.js, Fassung 31).
 *
 * Die Zusage bleibt für alle, die keinen Kopplungslink öffnen: null Anfragen.
 * Mit Link geht erst nach „Ja, teilen“ etwas weg, und zwar nur an die
 * Datenbankfunktion des gekoppelten Supabase-Projekts. Unverändertes geht
 * kein zweites Mal; „Teilen beenden“ bittet um Löschen und vergisst die
 * Kopplung. Nichts davon erreicht hier wirklich jemanden: Alle fremden
 * Anfragen werden abgefangen und nur mitgeschrieben.
 *
 * Seit Fassung 39 fragt ein Pop-up statt einer Karte auf „Tag“ – dasselbe
 * Overlay wie „Neu in Body Check“. Geprüft wird auch: „Später“ und Escape
 * legen die Frage nur für dieses Öffnen weg, „Ja“ und „Nein“ beantworten
 * sie; die Einladung kommt (neuer Merkschlüssel) noch einmal; nie zwei
 * Pop-ups zugleich; der Fokus bleibt drin; ein Tipp daneben schließt nichts.
 *
 * tests/umgebung.mjs belegt „Neu“ in jedem Browser als schon gezeigt; das
 * genügt überall außer in Teil 8, der „Neu“ gezielt offen stellt.
 */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { URL, KEY, HANDY, NEU_SCHLUESSEL, ROOT, pruefer, vorTagen } from './umgebung.mjs';

const VERSION = (/const VERSION = '([^']+)'/.exec(readFileSync(`${ROOT}/sw.js`, 'utf8')) || [])[1];

const { check, ende } = pruefer();
const browser = await chromium.launch();
const eigen = new global.URL(URL).origin;

const PROJEKT = 'abcdefghijklmnopqrst';
const KOPPLUNG = 'a'.repeat(32) + 'B'.repeat(32);
const link = (o) => `${URL}#teilen=${Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
const GUT = { r: PROJEKT, k: 'sb_publishable_probeprobeprobeprobe', c: KOPPLUNG, n: 'Kim' };

const ZUSTAND = {
  begruesst: true,
  tab: 'heute',
  eintraege: [
    { id: 'e1', am: vorTagen(1), um: '08:00', art: 'essen', was: 'Haferbrei', portion: 'normal', zutaten: [] },
    { id: 'b1', am: vorTagen(1), um: '14:00', art: 'beschwerde', staerke: 5, arten: ['brennen'], notiz: 'Geheimwort' },
  ],
  tage: {},
};

const EINGELADEN_V1 = 'bauchbuch.teilen.eingeladen.v1';
const EINGELADEN_V2 = 'bauchbuch.teilen.eingeladen.v2';
const WARTET = 'bauchbuch.teilen.wartet.v1';

/** Die Frage als Pop-up: genau eins, außerhalb von #view, und „Tag“ trägt keine Karte dazu. */
async function popSteht(page) {
  return await page.locator('.neu-pop #teilen-dialog.teilen-frage').count() === 1
    && await page.locator('#view .teilen-frage').count() === 0
    && await page.locator('[aria-modal="true"]').count() === 1;
}
const popWeg = async (page) => await page.locator('.teilen-frage').count() === 0;
/** Wie viele Dialoge je zugleich standen – über jede Änderung der Seite hinweg. */
const POP_ZAEHLER = () => {
  window.__popHoechst = 0;
  new MutationObserver(() => {
    window.__popHoechst = Math.max(window.__popHoechst, document.querySelectorAll('[aria-modal="true"]').length);
  }).observe(document, { childList: true, subtree: true });
};

async function neu({ antwort = 200 } = {}) {
  const ctx = await browser.newContext({ viewport: HANDY, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const fehler = [];
  const fremd = [];
  const vorschlag = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await page.route('**://**', (route) => {
    const r = route.request();
    if (r.url().startsWith(eigen)) return route.continue();
    const f = { url: r.url(), methode: r.method(), rumpf: r.postData() || '', apikey: r.headers().apikey || '' };
    // Die Frage nach Vorschlägen (Fassung 41) zählt getrennt; Teil 9 prüft sie.
    if (/\/rpc\/bodycheck_vorschlag_/.test(f.url)) vorschlag.push(f); else fremd.push(f);
    return route.fulfill({ status: antwort, contentType: 'application/json', body: '1' });
  });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(([k, z]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(z)); }, [KEY, ZUSTAND]);
  await page.reload({ waitUntil: 'networkidle' });
  return { ctx, page, fehler, fremd, vorschlag };
}

/* ---------- 1. Ohne Link: nichts ---------- */
{
  const { ctx, page, fremd, fehler } = await neu();
  await page.reload({ waitUntil: 'networkidle' });
  for (const tab of ['heute', 'mehr', 'heute']) {
    await page.locator(`[data-act="tab"][data-tab="${tab}"]`).click();
    await page.waitForTimeout(200);
  }
  await page.locator('#wasserMehr').click();
  await page.waitForTimeout(4500);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(300);
  check(fremd.length === 0, `ohne Kopplungslink: null Anfragen nach draußen (${fremd.length})`);
  check(await page.locator('.teilen-frage, .teilen-karte').count() === 0, 'ohne Link: keine Teilen-Karte');
  check(await page.locator('.neu-pop').count() === 0, 'ohne Link: kein Pop-up');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 2. Mit Link: erst fragen, „Nein“ heißt nichts ---------- */
{
  const { ctx, page, fremd } = await neu();
  await page.goto(link(GUT), { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  check(await popSteht(page), 'mit Link: die Frage steht als Pop-up da, nicht als Karte auf „Tag“');
  const dlg = page.locator('#teilen-dialog');
  check(await dlg.getAttribute('role') === 'dialog' && await dlg.getAttribute('aria-modal') === 'true'
    && (await page.locator('#teilen-titel').innerText()).trim() === 'Dein Tagebuch mit Kim teilen?',
  'mit role="dialog", aria-modal und der Überschrift „Dein Tagebuch mit Kim teilen?“');
  const txt = (await dlg.innerText()).replace(/\s+/g, ' ');
  check(txt.includes('Link von Kim') && txt.includes('alle Einträge, Mittel, Werte und Notizen')
    && txt.includes('Bis du zustimmst, geht nichts weg') && txt.includes('Unter „Mehr“ kannst du das Teilen jederzeit beenden'),
  'das Pop-up sagt, was geteilt wird, dass vorher nichts weggeht und wie man es beendet');
  check(await page.locator('#teilen-dialog [data-act="teilen-ja"].btn-primary').innerText() === 'Ja, teilen'
    && await page.locator('#teilen-dialog [data-act="teilen-nein"]').innerText() === 'Nein'
    && await page.locator('#teilen-dialog [data-act="teilen-spaeter"]').innerText() === 'Später',
  'Knöpfe „Ja, teilen“, „Nein“ und „Später“');
  check(await page.evaluate(() => document.getElementById('view').inert && document.getElementById('tabbar').inert),
    'Inhalt und Reiter dahinter sind inert');
  check(!(await page.evaluate(() => location.hash)), 'die Adresse ist wieder sauber');
  await page.waitForTimeout(4500);
  check(fremd.length === 0, `vor dem Ja: null Anfragen (${fremd.length})`);
  await page.locator('[data-act="teilen-nein"]').click();
  await page.waitForTimeout(300);
  check(await popWeg(page) && await page.evaluate(() => !document.getElementById('view').inert),
    '„Nein“ schließt das Pop-up, der Inhalt ist wieder bedienbar');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  check(await popWeg(page), '„Nein“: die Frage kommt nicht wieder');
  check(fremd.length === 0, `„Nein“: null Anfragen (${fremd.length})`);
  await ctx.close();
}

/* ---------- 3. „Ja“: genau der Stand, an genau das Ziel, Unverändertes nicht noch einmal ---------- */
{
  const { ctx, page, fremd, fehler } = await neu();
  await page.goto(link(GUT), { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  check(await popSteht(page), '„Ja“: vorher steht das Pop-up');
  await page.locator('[data-act="teilen-ja"]').click();
  await page.waitForTimeout(600);
  check(await popWeg(page), '„Ja“ schließt das Pop-up');
  const ziel = `https://${PROJEKT}.supabase.co/rest/v1/rpc/bodycheck_melden`;
  check(fremd.length === 1 && fremd[0].url === ziel && fremd[0].methode === 'POST',
    `„Ja“: ein POST an die Funktion des gekoppelten Projekts (${JSON.stringify(fremd.map((f) => f.url))})`);
  let rumpf = {};
  try { rumpf = JSON.parse(fremd[0].rumpf); } catch { /* bleibt leer */ }
  check(rumpf.p_kopplung === KOPPLUNG && fremd[0].apikey === GUT.k, 'mit Kopplung und öffentlichem Schlüssel aus dem Link');
  check(Array.isArray(rumpf.p_stand && rumpf.p_stand.eintraege) && JSON.stringify(rumpf.p_stand).includes('Geheimwort'),
    'der Rumpf ist der Tagebuchstand');
  // Fassung 41: die echte Fassung, nicht mehr fest 'v31' – dieselbe wie VERSION in sw.js.
  check(rumpf.p_fassung === VERSION && /^v\d+$/.test(VERSION),
    `mit der laufenden Fassung (${rumpf.p_fassung}, sw.js: ${VERSION})`);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(300);
  check(fremd.length === 1, `unverändert: kein zweites Mal (${fremd.length})`);
  check(await popWeg(page), '„Ja“: die Frage kommt nicht wieder');
  await page.locator('#wasserMehr').click();
  await page.waitForTimeout(4800);
  check(fremd.length === 2, `nach einer Änderung: noch einmal (${fremd.length})`);
  await page.locator('[data-act="tab"][data-tab="mehr"]').click();
  await page.waitForTimeout(300);
  check((await page.locator('.teilen-karte').innerText()).includes('Geteilt mit Kim'), 'unter „Mehr“ steht, mit wem geteilt wird');
  // Die Kopplung gehört zum Gerät, nicht ins Tagebuch.
  const sicherung = await page.evaluate(async () => (await import('/js/store.js')).alsJSON());
  check(!sicherung.includes(KOPPLUNG) && !sicherung.includes('supabase'), 'die Sicherung enthält die Kopplung nicht');
  page.once('dialog', (d) => d.accept());
  await page.locator('[data-act="teilen-beenden"]').click();
  await page.waitForTimeout(600);
  check(fremd.length === 3 && fremd[2].url === `https://${PROJEKT}.supabase.co/rest/v1/rpc/bodycheck_beenden`,
    '„Teilen beenden“: eine Bitte ums Löschen');
  await page.locator('[data-act="tab"][data-tab="heute"]').click();
  await page.locator('#wasserMehr').click();
  await page.waitForTimeout(4800);
  check(fremd.length === 3, `danach: nichts mehr (${fremd.length})`);
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 4. Ein Link mit fremdem Ziel wird nicht angenommen ---------- */
{
  const { ctx, page, fremd } = await neu();
  for (const boese of [{ ...GUT, r: 'evil.example.com/x' }, { ...GUT, c: 'kurz' }, { ...GUT, n: '' }]) {
    await page.goto(link(boese), { waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    check(await popWeg(page) && await page.locator('.neu-pop').count() === 0, `kein Ziel außer einem Supabase-Projekt, nichts Unvollständiges (${Object.keys(boese).find((k) => boese[k] !== GUT[k])})`);
  }
  check(fremd.length === 0, 'und nichts geht weg');
  await ctx.close();
}

/* ---------- 5. Ohne Netz: nichts als geschickt gemerkt ---------- */
{
  const { ctx, page, fremd } = await neu({ antwort: 503 });
  await page.goto(link(GUT), { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  await page.locator('[data-act="teilen-ja"]').click();
  await page.waitForTimeout(600);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(600);
  check(fremd.length >= 2, `gescheitert: beim nächsten Anlass noch einmal (${fremd.length})`);
  await ctx.close();
}

/* ---------- 6. Code in der App einfügen (Link ging in Safari auf) ---------- */
{
  const { ctx, page, fremd } = await neu();
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('[data-act="tab"][data-tab="mehr"]').click();
  await page.waitForTimeout(200);
  await page.locator('.teilen-einrichten summary').click();
  await page.locator('#teilenCode').fill('kein code');
  await page.locator('[data-act="teilen-code"]').click();
  await page.waitForTimeout(200);
  check(await page.locator('.teilen-frage').count() === 0, 'ein ungültiger Code: keine Frage');
  await page.locator('.teilen-einrichten summary').click().catch(() => {});
  await page.locator('#teilenCode').fill(link(GUT));
  await page.locator('[data-act="teilen-code"]').click();
  await page.waitForTimeout(300);
  check(await popSteht(page), 'der eingefügte Link führt zur Frage als Pop-up');
  check(await page.evaluate(() => (document.querySelector('.tab.an') || {}).id) === 'tab-mehr',
    'dafür muss niemand den Reiter wechseln');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check(await popWeg(page), 'Escape legt die Frage weg');
  check(fremd.length === 0, 'und noch geht nichts weg');
  await ctx.close();
}

/* ---------- 7. Die Einladung: als Pop-up, bis „Ja“ oder „Nein“, ohne Ja nichts ---------- */

/** Ein Browser wie in der veröffentlichten App, alle Anfragen nach draußen abgefangen. */
async function eingeladen({ vorher = null, neuOffen = false } = {}) {
  const ctx = await browser.newContext({ viewport: HANDY, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { window.__einladungProbe = true; });
  await ctx.addInitScript(POP_ZAEHLER);
  const page = await ctx.newPage();
  const fremd = [];
  const fehler = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await page.route('**://**', (route) => {
    const r = route.request();
    if (r.url().startsWith(eigen)) return route.continue();
    if (!/\/rpc\/bodycheck_vorschlag_/.test(r.url())) fremd.push({ url: r.url(), rumpf: r.postData() || '' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '1' });
  });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(([k, z, v, nk, no]) => {
    localStorage.clear();
    localStorage.setItem(k, JSON.stringify(z));
    if (v) localStorage.setItem(v, '1');
    // „Neu in Body Check“ gezielt offen: alle Neuerungen ungelesen.
    if (no) localStorage.setItem(nk, '0');
  }, [KEY, ZUSTAND, vorher, NEU_SCHLUESSEL, neuOffen]);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  return { ctx, page, fremd, fehler };
}
const lies = (page, k) => page.evaluate((x) => localStorage.getItem(x), k);
const neuladen = async (page) => { await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(300); };

{
  const { ctx, page, fremd, fehler } = await eingeladen();
  // Ein leeres Tagebuch wird nicht gefragt.
  await page.evaluate(([k]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify({ begruesst: true, tab: 'heute', eintraege: [], tage: {} })); }, [KEY]);
  await neuladen(page);
  check(await popWeg(page) && await page.locator('.neu-pop').count() === 0, 'Einladung: ein leeres Tagebuch wird nicht gefragt');
  await page.evaluate(([k, z]) => localStorage.setItem(k, JSON.stringify(z)), [KEY, ZUSTAND]);
  await neuladen(page);
  // Der Name kommt aus der Kopplung, nicht aus dem Test.
  const n = JSON.parse(await lies(page, WARTET) || '{}').n || '';
  check(!!n && await popSteht(page)
    && (await page.locator('#teilen-titel').innerText()).trim() === `Dein Tagebuch mit ${n} teilen?`,
  'Einladung: mit Einträgen steht das Pop-up von selbst da, mit dem Namen aus der Kopplung');
  check((await page.locator('#teilen-dialog').innerText()).includes('lädt dich ein'), 'Einladung: es sagt, dass es eine Einladung ist');
  check(await lies(page, EINGELADEN_V2) === null, 'Einladung: das Anzeigen allein merkt nichts');

  // Der Fokus steht im Dialog und bleibt drin.
  check(await page.evaluate(() => document.activeElement && document.activeElement.id === 'teilen-dialog'),
    'der Fokus steht im Pop-up');
  let drin = true;
  const besucht = new Set();
  for (let i = 0; i < 7; i += 1) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => [!!document.activeElement.closest('#teilen-dialog'), document.activeElement.textContent.trim()]);
    drin = drin && r[0];
    besucht.add(r[1]);
  }
  check(drin, 'Tab läuft nie aus dem Pop-up heraus');
  check(besucht.has('Ja, teilen') && besucht.has('Nein') && besucht.has('Später'), `Tab erreicht jeden Knopf (${[...besucht].join(' | ')})`);
  for (let i = 0; i < 7; i += 1) {
    await page.keyboard.press('Shift+Tab');
    drin = drin && await page.evaluate(() => !!document.activeElement.closest('#teilen-dialog'));
  }
  check(drin, 'Shift+Tab auch nicht');

  // Ein Tipp auf den Hintergrund schließt nichts.
  await page.mouse.click(6, 6);
  await page.waitForTimeout(200);
  check(await popSteht(page), 'ein Tipp auf den Hintergrund schließt nichts');
  await page.waitForTimeout(4500);
  check(fremd.length === 0, 'Einladung: vor dem Ja geht nichts weg');

  // „Später“: nur für dieses Öffnen.
  await page.locator('#teilen-spaeter').click();
  await page.waitForTimeout(300);
  check(await popWeg(page) && await page.evaluate(() => !document.getElementById('view').inert),
    '„Später“ schließt das Pop-up, „Tag“ trägt keine Karte dazu');
  check(await lies(page, EINGELADEN_V2) === null && !!(await lies(page, WARTET)), '„Später“ ist keine Antwort: nichts gemerkt, die Kopplung wartet');
  await page.locator('[data-act="tab"][data-tab="mehr"]').click();
  await page.locator('[data-act="tab"][data-tab="heute"]').click();
  await page.waitForTimeout(200);
  check(await popWeg(page), 'beim selben Öffnen kommt es nicht wieder');
  await neuladen(page);
  check(await popSteht(page), '„Später“: beim nächsten Öffnen kommt es wieder');

  // Escape wie „Später“.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check(await popWeg(page) && await lies(page, EINGELADEN_V2) === null, 'Escape schließt es, ohne etwas zu merken');
  await neuladen(page);
  check(await popSteht(page), 'Escape: beim nächsten Öffnen kommt es wieder');

  // „Nein“: beantwortet, nie wieder.
  await page.locator('#teilen-nein').click();
  await page.waitForTimeout(300);
  check(await popWeg(page) && await lies(page, EINGELADEN_V2) === '1' && !(await lies(page, WARTET)),
    '„Nein“ merkt die Antwort und vergisst die Kopplung');
  await neuladen(page);
  await neuladen(page);
  check(await popWeg(page) && await page.locator('.neu-pop').count() === 0, 'Einladung: nach „Nein“ kommt sie nicht wieder');
  check(fremd.length === 0, `Einladung: nach „Nein“ geht nichts weg (${fremd.length})`);
  check(await page.evaluate(() => window.__popHoechst) <= 1, 'nie zwei Pop-ups zugleich');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 7b. Schon einmal als Karte gefragt (v1), aber nie als Pop-up: noch einmal; „Ja“ ---------- */
{
  const { ctx, page, fremd, fehler } = await eingeladen({ vorher: EINGELADEN_V1 });
  check(await popSteht(page), 'mit dem Merkzeichen v1, aber ohne v2: die Einladung kommt noch einmal');
  await page.waitForTimeout(4500);
  check(fremd.length === 0, 'und vor dem Ja geht nichts weg');
  await page.locator('#teilen-ja').click();
  await page.waitForTimeout(800);
  let r = {};
  try { r = JSON.parse(fremd[0].rumpf); } catch { /* leer */ }
  check(fremd.length === 1 && fremd[0].url.endsWith('/rest/v1/rpc/bodycheck_melden') && /^[a-z0-9]{8,32}$/.test(r.p_geraet || ''),
    `Einladung: nach „Ja“ genau ein Versand, mit einer Zufallskennung des Geräts (${fremd.length})`);
  check(await popWeg(page) && await lies(page, EINGELADEN_V2) === '1', '„Ja“ schließt das Pop-up und merkt die Antwort');
  await neuladen(page);
  await neuladen(page);
  check(await popWeg(page), 'Einladung: nach „Ja“ kommt sie nicht wieder');
  check(fremd.length === 1, `und unverändert geht nichts noch einmal weg (${fremd.length})`);
  // Teilen aktiv, v2 weg: gefragt wird trotzdem nicht.
  await page.evaluate((k) => localStorage.removeItem(k), EINGELADEN_V2);
  await neuladen(page);
  check(await popWeg(page), 'solange geteilt wird, fragt die Einladung nicht');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 8. „Neu in Body Check“ wartet, bis das Teilen-Pop-up zu ist ---------- */
{
  const { ctx, page, fremd, fehler } = await eingeladen({ neuOffen: true });
  check(await popSteht(page) && await page.locator('#neu-dialog').count() === 0,
    'Teilen und „Neu“ offen: erst das Teilen, „Neu“ nicht daneben');
  // Ein Doppeltipp auf „Später“ – der zweite Tipp darf „Neu“ nicht gleich wieder schließen.
  await page.locator('#teilen-spaeter').dblclick();
  await page.waitForTimeout(700);
  check(await popWeg(page) && await page.locator('#neu-dialog').count() === 1 && await page.locator('[aria-modal="true"]').count() === 1,
    'nach „Später“: „Neu“ kommt gleich danach, allein');
  check(await page.evaluate(() => document.activeElement && document.activeElement.id === 'neu-dialog'), 'mit dem Fokus darin');
  await page.locator('#neu-verstanden').click();
  await page.waitForTimeout(300);
  check(await page.locator('.neu-pop').count() === 0, '„Verstanden“: kein Pop-up mehr');
  check(await page.evaluate(() => window.__popHoechst) === 1, 'nie zwei Pop-ups zugleich');
  await neuladen(page);
  check(await popSteht(page) && await page.locator('#neu-dialog').count() === 0, 'beim nächsten Öffnen nur wieder das Teilen');
  await page.locator('#teilen-nein').click();
  await page.waitForTimeout(300);
  check(await page.locator('.neu-pop').count() === 0 && fremd.length === 0, '„Nein“: danach nichts mehr, nichts geht weg');
  check(await page.evaluate(() => window.__popHoechst) === 1, 'auch hier nie zwei zugleich');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

/* ---------- 9. Vorschläge für „Meine Mittel“ (Fassung 41) ---------- */

const VS = 'bauchbuch.teilen.vorschlag.zuletzt.v1';
const AKTIV = 'bauchbuch.teilen.v1';
const VORSCHLAG = {
  id: 42,
  von: 'Kim',
  mittel: [
    { mittel: 'Pantoprazol', dosis: '40 mg', tageszeit: 'morgens', bezug: 'vor', hinweis: 'Wie besprochen' },
    { mittel: 'Ibuprofen', dosis: '400 mg' },
    { mittel: 'Medikinet adult', dosis: '10 mg', tageszeit: 'morgens', form: 'pellet' },
    { mittel: 'Magnesium<b>' },
  ],
};
/** Ein Gerät, das schon teilt; die Funktionen beim Projekt antworten wie angegeben. */
async function mitVorschlag({ antwort = VORSCHLAG, aktiv = true, meine = [], zuletzt = null } = {}) {
  const ctx = await browser.newContext({ viewport: HANDY, serviceWorkers: 'block' });
  await ctx.addInitScript(POP_ZAEHLER);
  const page = await ctx.newPage();
  const fremd = [];
  const fehler = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await page.route('**://**', (route) => {
    const r = route.request();
    if (r.url().startsWith(eigen)) return route.continue();
    fremd.push({ url: r.url(), rumpf: r.postData() || '', apikey: r.headers().apikey || '' });
    const holen = r.url().endsWith('/rpc/bodycheck_vorschlag_holen');
    return route.fulfill({ status: 200, contentType: 'application/json', body: holen ? JSON.stringify(antwort) : '1' });
  });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(([k, z, a, kp, vs, zl]) => {
    localStorage.clear();
    localStorage.setItem(k, JSON.stringify(z));
    if (a) localStorage.setItem(kp, JSON.stringify({ ...a, zuletzt: '2026-12-01T10:00:00Z', abdruck: '' }));
    if (zl) localStorage.setItem(vs, JSON.stringify(zl));
  }, [KEY, { ...ZUSTAND, standardMittel: meine }, aktiv ? GUT : null, AKTIV, VS, zuletzt]);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  return { ctx, page, fremd, fehler };
}
const holenAnfragen = (fremd) => fremd.filter((f) => f.url.endsWith('/rpc/bodycheck_vorschlag_holen'));
const erledigtAnfragen = (fremd) => fremd.filter((f) => f.url.endsWith('/rpc/bodycheck_vorschlag_erledigt'));
const vPop = (page) => page.locator('.neu-pop #vorschlag-dialog');
const meineMittel = (page) => page.evaluate((k) => (JSON.parse(localStorage.getItem(k)) || {}).standardMittel || [], KEY);

// Ohne Teilen: keine einzige Anfrage, auch nicht nach Vorschlägen.
{
  const { ctx, page, fremd, fehler } = await mitVorschlag({ aktiv: false });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(4500);
  check(fremd.length === 0 && await vPop(page).count() === 0, `Vorschläge ohne Teilen: null Anfragen (${fremd.length})`);
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

// Mit Teilen: Pop-up mit den Mitteln, vorausgewählt; „Übernehmen“ legt an und meldet erledigt.
{
  const { ctx, page, fremd, fehler } = await mitVorschlag({ meine: [{ id: 'm0', mittel: 'Ibuprofen', dosis: '400 mg', tageszeit: null, bezug: null }] });
  const h = holenAnfragen(fremd);
  let r = {};
  try { r = JSON.parse(h[0].rumpf); } catch { /* leer */ }
  const geraet = await lies(page, 'bauchbuch.teilen.geraet.v1');
  check(h.length === 1 && h[0].url === `https://${PROJEKT}.supabase.co/rest/v1/rpc/bodycheck_vorschlag_holen`
    && r.p_kopplung === KOPPLUNG && r.p_geraet === geraet && Object.keys(r).length === 2 && h[0].apikey === GUT.k,
  `beim Öffnen genau eine Frage an bodycheck_vorschlag_holen, mit Kopplung und Gerätekennung (${h.length})`);
  check(await vPop(page).count() === 1 && await page.locator('[aria-modal="true"]').count() === 1, 'das Pop-up mit dem Vorschlag steht');
  const titel = await page.locator('#vorschlag-titel').innerText();
  check(titel === 'Kim hat dir Mittel für ‚Meine Mittel‘ vorbereitet', `Überschrift mit dem Namen (${titel})`);
  const zeilen = await page.locator('.vorschlag-zeile').allInnerTexts();
  check(zeilen.length === 4 && await page.locator('.vorschlag-wahl:checked').count() === 4, `vier Mittel, alle vorausgewählt (${zeilen.length})`);
  check(zeilen[0].includes('Pantoprazol') && zeilen[0].includes('40 mg') && zeilen[0].includes('morgens') && zeilen[0].includes('vor dem Essen')
    && zeilen[0].includes('Hinweis von Kim: Wie besprochen'), `je Eintrag die Angaben (${zeilen[0].replace(/\s+/g, ' ')})`);
  check(await page.locator('#vorschlag-dialog b').evaluateAll((bs) => bs.some((b) => b.textContent === 'Magnesium b'))
    && await page.locator('#vorschlag-dialog b b').count() === 0, 'fremder Text wird nicht zu Markup');
  check(await page.locator('#vorschlag-ja').innerText() === 'Übernehmen' && await page.locator('#vorschlag-nein').innerText() === 'Nicht übernehmen'
    && await page.locator('#vorschlag-spaeter').innerText() === 'Später', 'Knöpfe „Übernehmen“, „Nicht übernehmen“, „Später“');
  check(await page.evaluate(() => document.getElementById('view').inert), 'Inhalt dahinter inert');
  // Das vierte abwählen, dann übernehmen.
  await page.locator('.vorschlag-wahl').nth(3).uncheck();
  await page.locator('#vorschlag-ja').click();
  await page.waitForTimeout(700);
  const mm = await meineMittel(page);
  check(mm.length === 3 && mm.some((m) => m.mittel === 'Pantoprazol' && m.dosis === '40 mg' && m.tageszeit === 'morgens' && m.bezug === 'vor')
    && mm.some((m) => m.mittel === 'Medikinet adult' && m.form === 'pellet') && !mm.some((m) => /Magnesium/.test(m.mittel))
    && mm.filter((m) => m.mittel === 'Ibuprofen').length === 1,
  `„Übernehmen“: die angehakten angelegt, Ibuprofen nicht doppelt, das abgewählte nicht (${mm.map((m) => m.mittel).join(', ')})`);
  check((await page.locator('#toast').innerText()).includes('2 Mittel unter „Meine Mittel“ angelegt') && (await page.locator('#toast').innerText()).includes('1 stand schon so da'),
    `die Meldung sagt, was angelegt wurde (${await page.locator('#toast').innerText()})`);
  const e = erledigtAnfragen(fremd);
  let er = {};
  try { er = JSON.parse(e[0].rumpf); } catch { /* leer */ }
  check(e.length === 1 && er.p_kopplung === KOPPLUNG && er.p_geraet === geraet && er.p_id === 42, `erledigt gemeldet, mit der Kennung (${e.length}: ${e[0] && e[0].rumpf})`);
  check(await vPop(page).count() === 0 && await page.evaluate(() => !document.getElementById('view').inert), 'danach ist das Pop-up weg');
  // Neu geöffnet innerhalb von sechs Stunden: keine neue Frage, kein Pop-up.
  await neuladen(page);
  await page.waitForTimeout(600);
  check(holenAnfragen(fremd).length === 1 && await vPop(page).count() === 0, 'gleich wieder geöffnet: keine neue Anfrage, kein Pop-up');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

// „Nicht übernehmen“ legt nichts an und meldet erledigt.
{
  const { ctx, page, fremd, fehler } = await mitVorschlag();
  await page.locator('#vorschlag-nein').click();
  await page.waitForTimeout(600);
  check((await meineMittel(page)).length === 0 && erledigtAnfragen(fremd).length === 1 && await vPop(page).count() === 0,
    '„Nicht übernehmen“: nichts angelegt, erledigt gemeldet');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

// „Später“ schließt nur; beim nächsten Öffnen kommt er wieder – ohne neue Anfrage, und Escape tut dasselbe.
{
  const { ctx, page, fremd, fehler } = await mitVorschlag();
  await page.locator('#vorschlag-spaeter').click();
  await page.waitForTimeout(400);
  check(await vPop(page).count() === 0 && (await meineMittel(page)).length === 0 && erledigtAnfragen(fremd).length === 0,
    '„Später“: zu, nichts angelegt, nichts gemeldet');
  await neuladen(page);
  await page.waitForTimeout(600);
  check(await vPop(page).count() === 1 && holenAnfragen(fremd).length === 1, '„Später“: beim nächsten Öffnen fragt das Pop-up wieder (ohne neue Anfrage)');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check(await vPop(page).count() === 0 && erledigtAnfragen(fremd).length === 0, 'Escape wie „Später“');
  // Nach sechs Stunden fragt die App wieder beim Projekt.
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify(Date.now() - 6 * 3600 * 1000 - 1000)), VS);
  await neuladen(page);
  await page.waitForTimeout(600);
  check(holenAnfragen(fremd).length === 2 && await vPop(page).count() === 1, 'nach sechs Stunden: eine neue Anfrage, das Pop-up wieder');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
}

// Obergrenze: Bei elf eigenen Mitteln passt nur eins dazu; null als Antwort heißt: nichts.
{
  const elf = Array.from({ length: 11 }, (_, i) => ({ id: `m${i}`, mittel: `Mittel ${i}`, dosis: '', tageszeit: null, bezug: null }));
  const { ctx, page, fremd, fehler } = await mitVorschlag({ meine: elf });
  await page.locator('#vorschlag-ja').click();
  await page.waitForTimeout(600);
  const mm = await meineMittel(page);
  check(mm.length === 12 && (await page.locator('#toast').innerText()).includes('höchstens 12'),
    `die Obergrenze gilt: zwölf, und die Meldung sagt es (${mm.length})`);
  check(erledigtAnfragen(fremd).length === 1, 'auch dann erledigt gemeldet');
  check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
  await ctx.close();
  const leer = await mitVorschlag({ antwort: null });
  check(holenAnfragen(leer.fremd).length === 1 && await vPop(leer.page).count() === 0 && leer.fehler.length === 0,
    'ohne Vorschlag (null): kein Pop-up');
  await leer.ctx.close();
}

await browser.close();
ende();
