/*
 * Erinnerungen zu den Mahlzeiten (Fassung 36, js/erinnern.js).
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
check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
await browser.close();
ende();
