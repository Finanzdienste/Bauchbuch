/*
 * Erinnerungen zu den Mahlzeiten (Fassung 36, js/erinnern.js) – und seit der
 * Fassung 41 die Erinnerung „Alle X Tage“ mit eigenem Text.
 *
 * Aus, bis jemand einschaltet. Eingeschaltet geht an den Server nur das Abo,
 * drei Uhrzeiten, die Zeitzone und welche Mahlzeiten heute schon eingetragen
 * sind – nie, was. Push-Dienst und Erlaubnis sind hier nachgestellt; alle
 * fremden Anfragen werden abgefangen und mitgeschrieben.
 */
import { chromium } from 'playwright';
import { URL, KEY, HANDY, pruefer, vorTagen } from './umgebung.mjs';

const { check, ende } = pruefer();
const browser = await chromium.launch();
const eigen = new global.URL(URL).origin;
const ctx = await browser.newContext({ viewport: HANDY, serviceWorkers: 'block' });
await ctx.addInitScript(() => {
  const abo = {
    endpoint: 'https://web.push.apple.com/probe',
    toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }; },
    unsubscribe: async () => { window.__abgemeldet = true; return true; },
  };
  let hat = null;
  const reg = { pushManager: { getSubscription: async () => hat, subscribe: async () => { hat = abo; return abo; } } };
  Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve(reg), register: async () => reg, addEventListener() {}, controller: null }, configurable: true });
  window.PushManager = function PushManager() {};
  window.Notification = { permission: 'default', requestPermission: async () => 'granted' };
});
const page = await ctx.newPage();
const fehler = [];
page.on('pageerror', (e) => fehler.push(e.message));
const fremd = [];
await page.route('**://**', (route) => {
  const r = route.request();
  if (r.url().startsWith(eigen)) return route.continue();
  fremd.push({ url: r.url(), methode: r.method(), rumpf: r.postData() || '' });
  const body = r.method() === 'GET' ? JSON.stringify({ oeffentlich: 'B' + 'A'.repeat(86) }) : '{"an":true}';
  return route.fulfill({ status: 200, contentType: 'application/json', body });
});
const rumpf = (i) => { try { return JSON.parse(fremd[i].rumpf); } catch { return {}; } };

await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ begruesst: true, tab: 'mehr', eintraege: [], tage: {} })), KEY);
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(3500);
check(fremd.length === 0, `aus: null Anfragen (${fremd.length})`);
check((await page.locator('.erinnern-karte').innerText()).includes('Aus.'), 'unter „Mehr“ steht die Karte, ausgeschaltet');

await page.locator('#erinnernZeit1').fill('13:15');
await page.locator('[data-act="erinnern-ein"]').click();
await page.waitForTimeout(800);
const melden = fremd.filter((f) => f.url.endsWith('/rpc/bodycheck_erinnerung_melden'));
check(fremd.some((f) => f.methode === 'GET' && f.url.endsWith('/functions/v1/bodycheck-erinnerung')), 'Einschalten holt den öffentlichen Schlüssel');
const r0 = melden.length ? JSON.parse(melden[0].rumpf) : {};
check(r0.p_an === true && r0.p_abo && r0.p_abo.endpoint === 'https://web.push.apple.com/probe'
  && JSON.stringify(r0.p_zeiten) === JSON.stringify(['08:30', '13:15', '18:30']) && Array.isArray(r0.p_erledigt) && r0.p_erledigt.length === 0,
  `beim Server: Abo, drei Uhrzeiten, nichts erledigt (${JSON.stringify(r0).slice(0, 200)})`);
check((await page.locator('.erinnern-karte').innerText()).includes('Eingeschaltet.'), 'die Karte sagt „Eingeschaltet.“');

// Eine Mahlzeit mittags: danach nur „mittags“, nicht was.
const vorher = fremd.length;
await page.evaluate(async (tag) => {
  const st = await import('/js/store.js');
  st.eintragen({ id: 'e1', art: 'essen', am: tag, um: '12:40', was: 'Geheimgericht', portion: 'normal', zutaten: [] });
}, vorTagen(0));
await page.waitForTimeout(3800);
const neu = fremd.slice(vorher).filter((f) => f.url.endsWith('/rpc/bodycheck_erinnerung_melden'));
const r1 = neu.length ? JSON.parse(neu[0].rumpf) : {};
check(neu.length === 1 && JSON.stringify(r1.p_erledigt) === '["mittags"]' && !('p_abo' in r1), `nach einer Mahlzeit: nur „mittags“ (${JSON.stringify(r1)})`);
check(!fremd.some((f) => f.rumpf.includes('Geheimgericht')), 'was gegessen wurde, geht nie mit');

page.once('dialog', (d) => d.accept());
await page.locator('[data-act="erinnern-aus"]').click();
await page.waitForTimeout(600);
const letzte = fremd.filter((f) => f.url.endsWith('/rpc/bodycheck_erinnerung_melden')).pop();
check(letzte && JSON.parse(letzte.rumpf).p_an === false && await page.evaluate(() => window.__abgemeldet === true), 'Ausschalten meldet ab und gibt das Abo auf');
const nachAus = fremd.length;
await page.evaluate(async (tag) => {
  const st = await import('/js/store.js');
  st.eintragen({ id: 'e2', art: 'essen', am: tag, um: '19:00', was: 'x', portion: 'normal', zutaten: [] });
}, vorTagen(0));
await page.waitForTimeout(3800);
check(fremd.length === nachAus, 'aus: danach nichts mehr');

/* ---------- Fassung 41: „Alle X Tage“ ---------- */

const plus = (n) => { const d = new Date(`${vorTagen(0)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const meldungen = () => fremd.filter((f) => f.url.endsWith('/rpc/bodycheck_erinnerung_melden')).map((f) => JSON.parse(f.rumpf));
const teil = page.locator('#intervall-teil');
check((await teil.innerText()).includes('Aus.'), '„Alle X Tage“ steht in der Karte „Erinnerungen“, aus');
check(await page.locator('#intervallTage').inputValue() === '28' && await page.locator('#intervallUhr').inputValue() === '09:00'
  && await page.locator('#intervallText').inputValue() === 'Zeit für deine Spritze' && await page.locator('#intervallStart').inputValue() === plus(28)
  && await page.locator('#intervallTage').getAttribute('min') === '7' && await page.locator('#intervallTage').getAttribute('max') === '90'
  && await page.locator('#intervallText').getAttribute('maxlength') === '80',
'Vorgaben: alle 28 Tage um 09:00, „Zeit für deine Spritze“, das nächste Mal in 28 Tagen; wählbar 7–90, Text bis 80 Zeichen');
check(fremd.length === nachAus, '„Alle X Tage“ aus: keine Anfrage');

// Außerhalb 7–90: nichts geht weg.
await page.locator('#intervallTage').fill('5');
await page.locator('[data-act="intervall-ein"]').click();
await page.waitForTimeout(500);
check(fremd.length === nachAus && (await page.locator('#toast').innerText()).includes('von 7 bis 90 Tagen'), 'alle 5 Tage: abgelehnt, ohne Anfrage');

// Einschalten, Mahlzeiten aus: Abo und „Alle X Tage“, ausdrücklich ohne Mahlzeiten.
await page.locator('#intervallTage').fill('30');
await page.locator('#intervallUhr').fill('07:45');
await page.locator('#intervallStart').fill(plus(3));
await page.locator('#intervallText').fill('Spritze \u0007 nicht vergessen');
await page.locator('[data-act="intervall-ein"]').click();
await page.waitForTimeout(800);
const i1 = meldungen().pop();
check(i1 && i1.p_an === true && i1.p_abo && i1.p_mahlzeiten === false && i1.p_intervall_tage === 30 && i1.p_intervall_uhr === '07:45'
  && i1.p_intervall_start === plus(3) && i1.p_intervall_text === 'Spritze nicht vergessen',
`beim Server: Abo, alle 30 Tage um 07:45, ab dem Tag, Text ohne Steuerzeichen, ohne Mahlzeiten (${JSON.stringify(i1 && { ...i1, p_abo: !!i1.p_abo })})`);
check(!JSON.stringify(i1).includes('Geheimgericht'), 'nichts aus dem Tagebuch');
const an = (await teil.innerText()).replace(/\s+/g, ' ');
check(an.includes('Eingeschaltet: alle 30 Tage um 07:45 Uhr') && await page.locator('[data-act="intervall-aus"]').count() === 1,
  `die Karte sagt, dass es an ist (${an.slice(0, 120)})`);
check((await page.locator('.erinnern-karte').innerText()).includes('Aus.'), 'die Mahlzeiten bleiben aus');
check(await page.evaluate(() => window.__abgemeldet === true), '(das Abo der Mahlzeiten war vorher aufgegeben)');

// Mahlzeiten dazu: eine Anmeldung mit beidem.
await page.locator('[data-act="erinnern-ein"]').click();
await page.waitForTimeout(800);
const i2 = meldungen().pop();
check(i2 && i2.p_an === true && Array.isArray(i2.p_zeiten) && !('p_mahlzeiten' in i2) && i2.p_intervall_tage === 30,
  'Mahlzeiten dazu: beides in einer Anmeldung');

// „Alle X Tage“ aus, Mahlzeiten an: neu angemeldet ohne „Alle X Tage“ – die Anmeldung der Fassung 40.
await page.locator('[data-act="intervall-aus"]').click();
await page.waitForTimeout(800);
const i3 = meldungen().pop();
check(i3 && i3.p_an === true && i3.p_abo && !Object.keys(i3).some((k) => k.startsWith('p_intervall') || k === 'p_mahlzeiten'),
  `„Alle X Tage“ aus: neu angemeldet ohne sie (${Object.keys(i3 || {}).join(',')})`);
check((await teil.innerText()).includes('Aus.') && await page.locator('#intervallTage').inputValue() === '30',
  'die Karte sagt „Aus.“, die Angaben bleiben für das nächste Mal');

// Wieder an, dann Mahlzeiten aus: „Alle X Tage“ bleibt, nur ohne Mahlzeiten.
await page.locator('[data-act="intervall-ein"]').click();
await page.waitForTimeout(800);
page.once('dialog', (d) => d.accept());
await page.locator('[data-act="erinnern-aus"]').click();
await page.waitForTimeout(800);
const i4 = meldungen().pop();
check(i4 && i4.p_an === true && i4.p_mahlzeiten === false && i4.p_intervall_tage === 30, 'Mahlzeiten aus: „Alle X Tage“ läuft weiter');
// Und zuletzt „Alle X Tage“ aus: alles aus, beim Server abgemeldet.
await page.locator('[data-act="intervall-aus"]').click();
await page.waitForTimeout(800);
const i5 = meldungen().pop();
check(i5 && i5.p_an === false && Object.keys(i5).length === 2, 'beides aus: beim Server abgemeldet (p_an: false)');

check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
await browser.close();
ende();
