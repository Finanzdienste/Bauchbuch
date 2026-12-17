/*
 * Fassung 43 in der App: Notrufleiste, Praxen mit Anruf, Vorrat und
 * „Neues Rezept holen“, kommende Termine mit Kalenderdatei, eigene Fragen,
 * die Erinnerung ans Rezept.
 *
 * Alles mit erfundenen Daten („Mittel A“, „Praxis Beispiel“). Push-Dienst
 * und Erlaubnis sind nachgestellt wie in tests/test-erinnern.mjs; jede fremde
 * Anfrage wird abgefangen und mitgeschrieben. An den Server geht bei der
 * Erinnerung ans Rezept nur ein Datum – und p_rezept_tag nur, wenn sie an ist.
 */
import { chromium } from 'playwright';
import {
  URL, EINZEL, KEY, HANDY, pruefer, vorTagen,
} from './umgebung.mjs';

const { check, ende } = pruefer();
const browser = await chromium.launch();
const eigen = new global.URL(URL).origin;
const heute = vorTagen(0);
const inTagen = (n) => vorTagen(-n);

const PRAXIS = { id: 'p1', name: 'Praxis Beispiel', fach: 'Allgemeinmedizin', tel: '0123 456789', adresse: '', notiz: '' };
const STAND = {
  begruesst: true,
  tab: 'heute',
  eintraege: [],
  tage: {},
  standardMittel: [{
    id: 's1', mittel: 'Mittel A', dosis: '', tageszeit: 'morgens', bezug: null, praxis: 'p1',
    vorrat: { stand: 5, proTag: 1, packung: 30, seit: `${vorTagen(1)}T06:00` },
  }],
  aerzte: [PRAXIS],
  terminPlan: [{ id: 't1', am: inTagen(3), um: '09:30', praxis: 'p1', anlass: 'Kontrolle' }],
  eigeneFragen: [{ id: 'f1', text: 'Erste eigene Frage?', erledigt: false, am: heute }],
};

const ctx = await browser.newContext({ viewport: HANDY, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addInitScript(() => {
  const abo = {
    endpoint: 'https://web.push.apple.com/probe',
    toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }; },
    unsubscribe: async () => true,
  };
  let hat = null;
  const reg = { pushManager: { getSubscription: async () => hat, subscribe: async () => { hat = abo; return abo; } } };
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { ready: Promise.resolve(reg), register: async () => reg, addEventListener() {}, controller: null }, configurable: true,
  });
  window.PushManager = function PushManager() {};
  window.Notification = { permission: 'default', requestPermission: async () => 'granted' };
  // Teilen von Dateien nachgestellt: mitschreiben, was geteilt wird, und ob noch im Tipp.
  window.__geteilt = [];
  if (!window.__ohneTeilen) {
    navigator.canShare = (d) => !!(d && d.files);
    navigator.share = async (d) => {
      const f = d.files[0];
      window.__geteilt.push({ name: f.name, typ: f.type, text: await f.text(), aktiv: navigator.userActivation ? navigator.userActivation.isActive : null });
    };
  }
});
const page = await ctx.newPage();
const fehler = [];
page.on('pageerror', (e) => fehler.push(e.message));
const fremd = [];
await page.route('**://**', (route) => {
  const r = route.request();
  if (r.url().startsWith(eigen) || r.url().startsWith('file:')) return route.continue();
  fremd.push({ url: r.url(), methode: r.method(), rumpf: r.postData() || '' });
  const body = r.method() === 'GET' ? JSON.stringify({ oeffentlich: `B${'A'.repeat(86)}` }) : '{"an":true}';
  return route.fulfill({ status: 200, contentType: 'application/json', body });
});
const ruhig = () => page.waitForTimeout(250);
const laden = async (zustand) => {
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(([k, z]) => {
    localStorage.clear();
    localStorage.setItem(k, JSON.stringify(z));
    localStorage.setItem('bodycheck.neu.gezeigt.v1', '9999');
  }, [KEY, zustand]);
  await page.reload({ waitUntil: 'networkidle' });
  await ruhig();
};
const zustand = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);

/* ---------- 1. Die Notrufleiste oben auf „Tag“ ---------- */

await laden(STAND);
const leiste = await page.evaluate(() => {
  const n = document.getElementById('notfall');
  return n && !n.hidden ? {
    links: [...n.querySelectorAll('a')].map((a) => a.getAttribute('href')),
    text: n.innerText.replace(/\s+/g, ' ').trim(),
    knopf: !!n.querySelector('[data-act="notfall-land"]'),
    kopf: document.querySelector('.topbar').getBoundingClientRect().height,
    breit: document.documentElement.scrollWidth <= window.innerWidth,
  } : null;
});
check(leiste && JSON.stringify(leiste.links) === JSON.stringify(['tel:112', 'tel:116117', 'tel:08001110111']),
  `die Leiste: 112, 116 117 und die TelefonSeelsorge als tel:-Links (${JSON.stringify(leiste)})`);
check(leiste && leiste.knopf && leiste.text.includes('Giftnotruf'), 'ohne Bundesland: „Giftnotruf“ führt zur Wahl');
check(leiste && leiste.breit, 'ohne seitliches Scrollen der Seite');

await page.locator('[data-act="notfall-land"]').click();
await ruhig();
check(await page.locator('.tab.an').getAttribute('id') === 'tab-mehr' && await page.locator('#notruf-karte').count() === 1,
  '„Giftnotruf“ führt zu „Mehr“ an die Karte „Notrufnummern“');
check(await page.evaluate(() => document.getElementById('notfall').hidden), 'unter „Mehr“ keine Leiste');
const kopfMehr = await page.evaluate(() => document.querySelector('.topbar').getBoundingClientRect().height);
check(leiste && Math.abs(leiste.kopf - kopfMehr) < 0.5,
  `die Kopfleiste ist mit der Leiste nicht höher als ohne – nichts rutscht (${leiste && leiste.kopf} / ${kopfMehr})`);
await page.locator('#bundesland').selectOption('BY');
await ruhig();
check((await zustand()).bundesland === 'BY', 'das Bundesland steht im Tagebuch');
check((await page.locator('#notruf-karte').innerText()).includes('089 19240'), 'die Karte nennt den Giftnotruf des Landes');
await page.locator('#tab-heute').click();
await ruhig();
check(await page.locator('#notfall a[href="tel:08919240"]').count() === 1, 'danach in der Leiste: Giftnotruf tel:08919240');

/* ---------- 2. „Neues Rezept holen“ und „Termin in 3 Tagen“ auf „Tag“ ---------- */

const rezept = page.locator('.rezept-karte');
check(await rezept.count() === 1 && (await rezept.innerText()).includes('Neues Rezept holen: Mittel A'),
  'auf „Tag“: „Neues Rezept holen: Mittel A“');
const rText = (await rezept.innerText()).replace(/\s+/g, ' ');
check(rText.includes('noch 5 Stück') && rText.includes('die App nimmt an, dass du es nimmst wie eingetragen'),
  `mit dem gezählten Rest und dem Hinweis aufs Zählen (${rText.slice(0, 160)})`);
check(await rezept.locator('a[href="tel:0123456789"]').count() === 1, 'und dem Anruf bei der Praxis');
const tk = page.locator('.termin-karte');
check(await tk.count() === 1 && (await tk.innerText()).includes('in 3 Tagen') && (await tk.innerText()).includes('1 offene Frage'),
  `der Termin in 3 Tagen mit einer offenen Frage (${(await tk.innerText()).replace(/\s+/g, ' ')})`);

await rezept.locator('[data-act="vorrat-packung"]').click();
await ruhig();
const nachPackung = (await zustand()).standardMittel[0].vorrat;
check(nachPackung.stand >= 34 && nachPackung.packung === 30 && nachPackung.seit.startsWith(heute),
  `＋ Neue Packung: 30 dazu, ab jetzt gezählt (${JSON.stringify(nachPackung)})`);
check(await page.locator('.rezept-karte').count() === 0, 'danach keine Karte „Neues Rezept holen“ mehr');

/* ---------- 3. „Meine Mittel“ mit Praxis, Vorrat und Ärzten ---------- */

await page.locator('#tab-mehr').click();
await ruhig();
const mm = page.locator('#meineMittel');
const mmText = (await mm.innerText()).replace(/\s+/g, ' ');
check(mmText.includes('🩺 Praxis Beispiel · Allgemeinmedizin') && mmText.includes('reicht bis ca.'),
  `beim Mittel: „🩺 Praxis Beispiel · Allgemeinmedizin“ und der Vorrat (${mmText.slice(0, 200)})`);
check(await mm.locator('a[href="tel:0123456789"]').count() >= 2, 'beim Mittel und bei der Praxis ein 📞-Link');

await page.locator('[data-act="arzt-neu"]').click();
await ruhig();
await page.locator('#arztName').fill('Zweite Praxis');
await page.locator('#arztFach').fill('Innere Medizin');
await page.locator('#arztTel').fill('ruf an');
await page.locator('[data-act="arzt-speichern"]').click();
await ruhig();
check((await zustand()).aerzte.length === 1, 'eine Nummer ohne Ziffern wird nicht gespeichert');
await page.locator('#arztTel').fill('+49 30 111 222');
await page.locator('[data-act="arzt-speichern"]').click();
await ruhig();
const aerzte = (await zustand()).aerzte;
check(aerzte.length === 2 && aerzte[1].name === 'Zweite Praxis' && aerzte[1].tel === '+49 30 111 222', 'eine zweite Praxis angelegt');
check(await page.locator('#aerzte-teil a[href="tel:+4930111222"]').count() === 1, 'mit tel:+4930111222');

// Ändern: das Mittel zur zweiten Praxis, ½ am Tag.
await page.locator('#meineMittel [data-act="meinmittel-aendern"]').first().click();
await ruhig();
await page.locator('#mmPraxis').selectOption(aerzte[1].id);
await page.locator('#mmStand').fill('10');
await page.locator('#mmProTag').fill('0,5');
await page.locator('[data-act="mm-speichern"]').click();
await ruhig();
const m1 = (await zustand()).standardMittel[0];
check(m1.praxis === aerzte[1].id && m1.vorrat.stand === 10 && m1.vorrat.proTag === 0.5,
  `gespeichert: zweite Praxis, 10 da, 0,5 am Tag (${JSON.stringify(m1)})`);
check((await mm.innerText()).includes('noch 10 Stück'), 'die Karte zeigt „noch 10 Stück“');

// 0 am Tag = bei Bedarf.
await page.locator('#meineMittel [data-act="meinmittel-aendern"]').first().click();
await ruhig();
await page.locator('#mmProTag').fill('0');
await page.locator('[data-act="mm-speichern"]').click();
await ruhig();
check((await mm.innerText()).includes('bei Bedarf') && !(await mm.innerText()).includes('reicht bis'), '0 am Tag: „bei Bedarf“, kein „reicht bis“');

// Praxis entfernen: das Mittel bleibt, ohne Praxis.
const weg = page.locator(`#aerzte-teil [data-act="arzt-weg"][data-id="${aerzte[1].id}"]`);
await weg.click();
await weg.click();
await ruhig();
const nachWeg = await zustand();
check(nachWeg.aerzte.length === 1 && nachWeg.standardMittel[0].praxis == null && nachWeg.standardMittel.length === 1,
  'Praxis entfernt: das Mittel bleibt, ohne Praxis');

/* ---------- 4. Kommende Termine, Kalenderdatei, Fragen ---------- */

const plan = page.locator('#termin-plan');
check((await plan.innerText()).includes('Kontrolle'), 'unter „Arzttermine“: der kommende Termin');
await plan.locator('[data-act="termin-ics"]').click();
await page.waitForTimeout(300);
const geteilt = await page.evaluate(() => window.__geteilt);
const ics = geteilt[0] ? geteilt[0].text : '';
check(geteilt.length === 1 && geteilt[0].typ === 'text/calendar' && geteilt[0].name === `arzttermin-${inTagen(3)}.ics`,
  `„In den Kalender“ teilt eine .ics-Datei (${JSON.stringify(geteilt.map((g) => [g.name, g.typ]))})`);
check(geteilt[0] && geteilt[0].aktiv !== false, 'noch im Tipp geteilt (kein await davor)');
check(ics.includes('BEGIN:VCALENDAR') && ics.includes(`DTSTART:${inTagen(3).replace(/-/g, '')}T093000\r\n`)
  && ics.includes('UID:termin-t1@bodycheck.local') && ics.includes('TRIGGER:-P1D'),
  'die Datei: VCALENDAR, Ortszeit ohne Zone, feste UID, Erinnerung am Vortag');
check(!ics.includes('Erste eigene Frage'), 'die eigenen Fragen stehen nicht im Kalender');

await plan.locator('[data-act="termin-plan-neu"]').click();
await ruhig();
await page.locator('#terminAm').fill(inTagen(20));
await page.locator('#terminUm').fill('14:00');
await page.locator('#terminAnlass').fill('Befund');
await page.locator('[data-act="termin-plan-speichern"]').click();
await ruhig();
check((await zustand()).terminPlan.length === 2, 'ein zweiter Termin gespeichert');

await page.locator('#frageNeu').fill('Zweite eigene Frage?');
await page.locator('[data-act="frage-neu"]').click();
await ruhig();
let fragen = (await zustand()).eigeneFragen;
check(fragen.length === 2 && fragen[1].text === 'Zweite eigene Frage?', 'eine Frage dazu');
await page.locator('#eigene-fragen [data-act="frage-umschalten"]').first().click();
await ruhig();
fragen = (await zustand()).eigeneFragen;
check(fragen[0].erledigt === true && await page.locator('.eigene-frage.erledigt').count() === 1, 'abgehakt = besprochen');

/* ---------- 5. Erinnerung ans Rezept: nur ein Datum, nur wenn an ---------- */

await page.locator('#erinnernZeit1').fill('13:15');
await page.locator('[data-act="erinnern-ein"]').click();
await page.waitForTimeout(800);
const melden = () => fremd.filter((f) => f.url.endsWith('/rpc/bodycheck_erinnerung_melden')).map((f) => JSON.parse(f.rumpf));
check(melden().length === 1 && !('p_rezept_tag' in melden()[0]), 'Mahlzeiten-Erinnerung allein: kein p_rezept_tag (wie beim alten Server)');

// Wieder ein Vorrat mit „am Tag“, damit es einen Tag gibt.
await page.locator('#meineMittel [data-act="meinmittel-aendern"]').first().click();
await ruhig();
await page.locator('#mmStand').fill('6');
await page.locator('#mmProTag').fill('1');
await page.locator('[data-act="mm-speichern"]').click();
await ruhig();
await page.locator('[data-act="rezept-ein"]').click();
await page.waitForTimeout(800);
const letzte = melden().at(-1);
const erwartet = await page.evaluate(async () => {
  const s = await import('/js/store.js');
  const r = await import('/js/rezept.js');
  const z = s.zustandLesen();
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return r.rezeptTag(z.standardMittel, {
    eintraege: z.eintraege, alle: z.standardMittel, schluessel: s.einnahmeSchluessel, heute: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
  });
});
check(letzte && letzte.p_rezept_tag === erwartet && /^\d{4}-\d{2}-\d{2}$/.test(erwartet),
  `eingeschaltet: p_rezept_tag ${erwartet} (${JSON.stringify(letzte && letzte.p_rezept_tag)})`);
check(!JSON.stringify(melden()).includes('Mittel A') && !JSON.stringify(fremd).includes('Praxis'), 'kein Mittel- oder Praxisname geht hinaus');
check((await page.locator('#rezept-erinnern').innerText()).includes('Eingeschaltet'), 'die Karte sagt „Eingeschaltet“');
await page.locator('[data-act="rezept-aus"]').click();
await page.waitForTimeout(800);
check(!('p_rezept_tag' in melden().at(-1)), 'ausgeschaltet: wieder ohne p_rezept_tag');

/* ---------- 6. Sicherung und „Alles löschen“ ---------- */

const sicherung = await page.evaluate(async () => JSON.parse((await import('/js/store.js')).alsJSON()));
const inhalt = sicherung.daten || sicherung.zustand || sicherung;
check(JSON.stringify(inhalt).includes('Praxis Beispiel') && JSON.stringify(inhalt).includes('Zweite eigene Frage?')
  && JSON.stringify(inhalt).includes('"bundesland":"BY"'), 'die Sicherung enthält Praxen, Termine, Fragen und Bundesland');
const leer = await page.evaluate(async () => {
  const s = await import('/js/store.js');
  s.allesLoeschen();
  const z = s.zustandLesen();
  return [z.aerzte.length, z.terminPlan.length, z.eigeneFragen.length, z.bundesland];
});
check(JSON.stringify(leer) === JSON.stringify([0, 0, 0, null]), `„Alles löschen“ räumt alles davon weg (${JSON.stringify(leer)})`);

// Ein alter Stand ohne die neuen Felder lädt ohne Fehler.
await laden({ begruesst: true, tab: 'mehr', eintraege: [], tage: {}, standardMittel: [{ id: 'a', mittel: 'Mittel A' }] });
check(await page.locator('#aerzte-teil').count() === 1 && await page.locator('#notruf-karte').count() === 1, 'ein alter Stand: alles da, leer');

/* ---------- 7. Ohne Teilen von Dateien: herunterladen ---------- */

const ctx2 = await browser.newContext({ viewport: HANDY, serviceWorkers: 'block', acceptDownloads: true });
await ctx2.addInitScript(() => { navigator.share = undefined; navigator.canShare = undefined; });
const p2 = await ctx2.newPage();
p2.on('pageerror', (e) => fehler.push(e.message));
await p2.goto(URL, { waitUntil: 'networkidle' });
await p2.evaluate(([k, z]) => { localStorage.setItem(k, JSON.stringify({ ...z, tab: 'mehr' })); localStorage.setItem('bodycheck.neu.gezeigt.v1', '9999'); }, [KEY, STAND]);
await p2.reload({ waitUntil: 'networkidle' });
const [download] = await Promise.all([p2.waitForEvent('download'), p2.locator('[data-act="termin-ics"]').click()]);
check(download.suggestedFilename() === `arzttermin-${inTagen(3)}.ics`, `ohne Teilen: Download (${download.suggestedFilename()})`);
await ctx2.close();

/* ---------- 8. Die Ein-Datei-Fassung ---------- */

await page.goto(EINZEL);
await page.evaluate(([k, z]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(z)); localStorage.setItem('bodycheck.neu.gezeigt.v1', '9999'); }, [KEY, STAND]);
await page.reload();
await ruhig();
check(await page.locator('#notfall a[href="tel:112"]').count() === 1 && await page.locator('.rezept-karte').count() === 1,
  'auch in dist/bauchbuch.html: Leiste und Rezeptkarte');

check(fremd.every((f) => /\/rpc\/bodycheck_erinnerung|\/functions\/v1\/bodycheck-erinnerung/.test(f.url)),
  `nach draußen nur die Erinnerung (${[...new Set(fremd.map((f) => f.url))].join(' | ')})`);
check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
await browser.close();
ende();
