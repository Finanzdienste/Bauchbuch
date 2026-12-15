/*
 * Periodenkrämpfe im Beschwerdebogen (Fassung 35): Sie gehen als
 * „Regelschmerz“ an den Tag und nicht als Bauchbeschwerde – sonst würden sie
 * dem Essen des Tages zugerechnet.
 */
import { chromium } from 'playwright';
import { URL, KEY, HANDY, pruefer, vorTagen } from './umgebung.mjs';

const { check, ende } = pruefer();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: HANDY });
const fehler = [];
page.on('pageerror', (e) => fehler.push(e.message));

const zustand = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);

await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ begruesst: true, tab: 'heute', eintraege: [], tage: {} })), KEY);
await page.reload({ waitUntil: 'networkidle' });

await page.locator('[data-act="neu"][data-art="beschwerde"]').first().click();
await page.waitForTimeout(200);
check(await page.locator('.periode-bogen summary').count() === 1, 'im Beschwerdebogen steht „Sind es Periodenkrämpfe?“');
await page.locator('.periode-bogen summary').click();
await page.locator('[data-act="periode-krampf"][data-n="2"]').click();
await page.waitForTimeout(300);
await page.evaluate(async () => (await import('/js/store.js')).sofortSchreiben());
const s = await zustand();
const heute = Object.keys(s.tage || {}).find((t) => s.tage[t].regelschmerz != null);
check(heute && s.tage[heute].regelschmerz === 2, `Regelschmerz „mittel“ steht am Tag (${JSON.stringify(s.tage)})`);
check(!(s.eintraege || []).some((e) => e.art === 'beschwerde'), 'und es gibt keine Bauchbeschwerde dazu');
check(await page.locator('.bogen-zu').count() === 0, 'der Bogen ist zu');
const m = await page.locator('#toast').innerText();
check(m.includes('nicht als Bauchbeschwerde') && m.includes('Periode ein'), `die Meldung sagt es und erinnert an die Periode (${m})`);

// Mit eingetragener Periode keine Erinnerung.
await page.evaluate(([k, t]) => {
  localStorage.setItem(k, JSON.stringify({ begruesst: true, tab: 'heute', eintraege: [], tage: { [t]: { blutung: 3 } } }));
}, [KEY, vorTagen(0)]);
await page.reload({ waitUntil: 'networkidle' });
await page.locator('[data-act="neu"][data-art="beschwerde"]').first().click();
await page.locator('.periode-bogen summary').click();
await page.locator('[data-act="periode-krampf"][data-n="3"]').click();
await page.waitForTimeout(300);
const m2 = await page.locator('#toast').innerText();
check(!m2.includes('Periode ein'), 'mit eingetragener Periode keine Erinnerung');
check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
await browser.close();
ende();
