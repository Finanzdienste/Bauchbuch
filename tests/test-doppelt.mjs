/*
 * Noch eine Einnahme? (Fassung 41)
 *
 * Wird ein Medikament eingetragen, das an diesem Tag schon dasteht, fragt die
 * App vorher: „<Name> ist heute schon um 07:30 eingetragen. Noch eine Einnahme
 * eintragen?“ – „Ja, noch eine“ oder „Abbrechen“. Geprüft wird hier der Weg
 * über den Bogen (die Knöpfe unter „Meine Mittel“ prüfen test-standardmittel,
 * test-zeit-mittel und test-adhs-ui):
 *
 *   * gleich ist derselbe Name ohne Dosis und Stärke, anders geschrieben;
 *   * „Abbrechen“ und Escape speichern nichts, der Bogen bleibt offen, wie er war;
 *   * „Ja, noch eine“ speichert genau einmal;
 *   * ein Nachtrag für einen anderen Tag fragt mit diesem Tag – und nur, wenn
 *     es an diesem Tag schon dasteht;
 *   * ein anderes Mittel und das Ändern eines Eintrags fragen nicht;
 *   * ein echter Dialog, der Fokus bleibt drin; keine Anfrage nach draußen.
 */
import { chromium } from 'playwright';
import { URL, KEY, HANDY, pruefer, vorTagen } from './umgebung.mjs';

const { check, ende } = pruefer();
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

const heute = vorTagen(0);
const vorgestern = vorTagen(2);
const ZUSTAND = {
  begruesst: true,
  tab: 'heute',
  eintraege: [
    { id: 'p1', art: 'medikament', am: heute, um: '07:30', mittel: 'Pantoprazol 40mg', dosis: '' },
    { id: 'p2', art: 'medikament', am: vorgestern, um: '08:00', mittel: 'Ibuprofen', dosis: '400 mg' },
    { id: 'p3', art: 'medikament', am: vorgestern, um: '20:15', mittel: 'ibuprofen 400', dosis: '' },
  ],
  tage: {},
};
await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate(([k, z]) => { localStorage.setItem(k, JSON.stringify(z)); }, [KEY, ZUSTAND]);
await page.reload({ waitUntil: 'networkidle' });

const kurz = (ms = 200) => page.waitForTimeout(ms);
const speicher = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const medis = async (am) => (await speicher()).eintraege.filter((e) => e.art === 'medikament' && (!am || e.am === am));
const frage = async () => ((await page.locator('#doppelt-dialog').count()) ? (await page.locator('#doppelt-text').innerText()).trim() : '');
async function bogen(name, { dosis = '', am = null } = {}) {
  await page.locator('[data-act="neu"][data-art="medikament"]').click();
  await kurz();
  if (am) {
    await page.locator('#bogenTag').fill(am);
    await page.locator('#bogenTag').dispatchEvent('change');
    await kurz();
  }
  await page.locator('#bogenMittel').fill(name);
  await page.locator('#bogenMittel').dispatchEvent('input');
  if (dosis) {
    await page.locator('#bogenDosis').fill(dosis);
    await page.locator('#bogenDosis').dispatchEvent('input');
  }
  await page.locator('[data-act="zeit-tageszeit"][data-id="mittags"]').click();
  await kurz();
  await page.locator('[data-act="bogen-speichern"]').click();
  await kurz(250);
}

/* ---------- 1. Gleicher Name, andere Schreibweise und Stärke: die Frage ---------- */

await bogen('pantoprazol', { dosis: '20 mg' });
check(await frage() === 'pantoprazol ist heute schon um 07:30 eingetragen. Noch eine Einnahme eintragen?',
  `„pantoprazol“ trifft „Pantoprazol 40mg“: die Frage mit Uhrzeit (${await frage()})`);
const dlg = page.locator('.neu-pop #doppelt-dialog');
check(await dlg.getAttribute('role') === 'dialog' && await dlg.getAttribute('aria-modal') === 'true'
  && await dlg.getAttribute('aria-describedby') === 'doppelt-text', 'ein echter Dialog, der seine Frage vorliest');
check(await page.locator('#doppelt-titel').innerText() === 'Schon eingetragen'
  && await page.locator('#doppelt-ja').innerText() === 'Ja, noch eine' && await page.locator('#doppelt-nein').innerText() === 'Abbrechen',
'Überschrift „Schon eingetragen“, Knöpfe „Ja, noch eine“ und „Abbrechen“');
check(!/\d+\s?mg|zu viel|Höchst|nicht mehr als|empf/i.test(await frage()), 'keine Dosis, keine Bewertung');
check(await page.locator('.bogen').count() === 1 && await page.evaluate(() => document.getElementById('view').inert),
  'der Bogen steht dahinter, inert');
check((await medis(heute)).length === 1, 'vor der Antwort nichts gespeichert');
let drin = true;
for (let i = 0; i < 4; i += 1) {
  await page.keyboard.press('Tab');
  drin = drin && await page.evaluate(() => !!document.activeElement.closest('#doppelt-dialog'));
}
check(drin, 'Tab bleibt im Dialog');

// „Abbrechen“: nichts gespeichert, der Bogen offen mit allem, was drinstand.
await kurz(450);
await page.locator('#doppelt-nein').click();
await kurz();
check(await page.locator('#doppelt-dialog').count() === 0 && await page.locator('.bogen').count() === 1
  && await page.locator('#bogenMittel').inputValue() === 'pantoprazol' && await page.locator('#bogenDosis').inputValue() === '20 mg',
'„Abbrechen“: die Frage zu, der Bogen offen, wie er war');
check((await medis(heute)).length === 1 && (await page.locator('#toast').innerText()).includes('Nichts eingetragen'),
  '„Abbrechen“: nichts gespeichert, und die Meldung sagt es');

// Escape wirkt wie „Abbrechen“.
await page.locator('[data-act="bogen-speichern"]').click();
await kurz(250);
check(await frage() !== '', 'noch einmal speichern: wieder die Frage');
await page.keyboard.press('Escape');
await kurz();
check(await page.locator('#doppelt-dialog').count() === 0 && await page.locator('.bogen').count() === 1 && (await medis(heute)).length === 1,
  'Escape: zu, nichts gespeichert, der Bogen bleibt');

// „Ja, noch eine“: genau ein neuer Eintrag.
await page.locator('[data-act="bogen-speichern"]').click();
await kurz(650);
await page.locator('#doppelt-ja').click();
await kurz(300);
const nachJa = await medis(heute);
check(nachJa.length === 2 && nachJa.some((e) => e.mittel === 'pantoprazol' && e.dosis === '20 mg') && await page.locator('.bogen').count() === 0,
  `„Ja, noch eine“: genau ein neuer Eintrag, der Bogen zu (${nachJa.length})`);

/* ---------- 2. Ein drittes Mal: alle Zeiten ---------- */

await bogen('Pantoprazol');
check(/^Pantoprazol ist heute schon um 07:30 und ≈12:30 eingetragen\. Noch eine Einnahme eintragen\?$/.test(await frage()),
  `zwei Einnahmen: beide Zeiten (${await frage()})`);
await kurz(450);
await page.locator('#doppelt-nein').click();
await kurz();
await page.locator('button.bogen-zu').click();
await kurz();

/* ---------- 3. Ein anderes Mittel fragt nicht ---------- */

await bogen('Paracetamol');
check(await frage() === '' && (await medis(heute)).length === 3, 'ein anderes Mittel: keine Frage, gleich eingetragen');

/* ---------- 4. Nachtrag für einen anderen Tag ---------- */

await bogen('Ibuprofen', { am: vorgestern });
const f4 = await frage();
check(/^Ibuprofen ist am .+ schon um 08:00 und 20:15 eingetragen\. Noch eine Einnahme eintragen\?$/.test(f4) && !f4.includes('heute'),
  `ein Nachtrag fragt mit seinem Tag, nicht „heute“ (${f4})`);
await kurz(450);
await page.locator('#doppelt-ja').click();
await kurz(300);
check((await medis(vorgestern)).length === 3, 'und trägt dort ein');
await bogen('Ibuprofen', { am: vorTagen(3) });
check(await frage() === '' && (await medis(vorTagen(3))).length === 1, 'an einem Tag ohne Ibuprofen: keine Frage');

/* ---------- 5. Ändern fragt nicht ---------- */

await page.locator('[data-act="tag-blaettern"][data-d="1"]').click();
await kurz();
await page.locator('.tag-datum').fill(heute);
await kurz();
const vorher = (await medis()).length;
await page.locator('[data-act="bearbeiten"]').first().click();
await kurz();
await page.locator('#bogenDosis').fill('20 mg');
await page.locator('#bogenDosis').dispatchEvent('input');
await page.locator('[data-act="bogen-speichern"]').click();
await kurz(250);
check(await frage() === '' && (await medis()).length === vorher, 'beim Ändern eines Eintrags keine Frage und kein neuer Eintrag');

check(fremd.length === 0, `keine Anfrage nach draußen (${fremd.length})`);
check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
await browser.close();
ende();
