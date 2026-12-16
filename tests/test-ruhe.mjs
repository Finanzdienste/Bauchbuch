/*
 * Die vier Übungen unter „Ruhe" außer dem Atmen (Fassung 37, js/ruhe.js):
 * Muskelentspannung, 5-4-3-2-1 Sinne, Körperreise und Wärme bei Krämpfen.
 *
 * Geprüft wird die Wahl oben im Reiter, der Start jeder Übung, die Folge der
 * Schritte mit nachgestellter Uhr (page.clock – sonst dauerte dieser Test
 * eine Dreiviertelstunde), „Beenden", der Timer bei der Wärme, der Lauf ohne
 * Ton – und dass dabei keine einzige Anfrage nach draußen geht.
 *
 * Den Ton zählt der Test wie tests/test-atem.mjs über die Oszillatoren, die
 * die Seite anlegt.
 */
import { chromium } from 'playwright';
import { URL, KEY, HANDY, SHOT, pruefer } from './umgebung.mjs';

const { check, ende } = pruefer();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: HANDY });
await ctx.addInitScript(() => {
  window.__toene = 0;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const echt = AC.prototype.createOscillator;
  AC.prototype.createOscillator = function zaehlend(...args) {
    window.__toene += 1;
    return echt.apply(this, args);
  };
});
const page = await ctx.newPage();
const fehler = [];
page.on('pageerror', (e) => fehler.push(`PAGEERROR: ${e.message}`));

const eigen = new global.URL(URL).origin;
const fremd = [];
page.on('request', (r) => {
  if (!r.url().startsWith(eigen) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) {
    fremd.push(`${r.method()} ${r.url()}`);
  }
});

await page.clock.install();
await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ begruesst: true, tab: 'ruhe' })), KEY);
await page.reload({ waitUntil: 'networkidle' });
// Ab hier steht die Uhr und läuft nur, wenn der Test sie weiterdreht – sonst
// verschöbe die echte Zeit zwischen zwei Schritten die Anzeige um eine Sekunde.
await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
await page.clock.runFor(300);

const text = async (sel) => ((await page.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toene = () => page.evaluate(() => window.__toene);
const tippe = async (sel) => { await page.locator(sel).first().click(); await page.clock.runFor(100); };
const ablauf = (id, minuten) => page.evaluate(
  ([i, m]) => import('./js/ruhe.js').then((r) => r.ruheAblauf(r.ruheVon(i), m)),
  [id, minuten],
);
const summe = (a) => a.reduce((s, x) => s + x.sek, 0);

/* ---------- Die Wahl oben im Reiter ---------- */

{
  const knoepfe = await page.locator('[data-act="ruhe-art"]').allTextContents();
  check(knoepfe.map((x) => x.trim()).join('|') === 'Atmen|Muskelentspannung|5-4-3-2-1 Sinne|Körperreise|Wärme bei Krämpfen',
    `oben stehen fünf Übungen zur Wahl (${knoepfe.map((x) => x.trim()).join(', ')})`);
  check(await page.locator('[data-act="ruhe-art"].an').getAttribute('data-id') === 'atmen',
    'ohne Wahl ist Atmen eingestellt');
  check(await page.locator('[data-act="atem-start"]').count() === 1 && await page.locator('.atem-kreis').count() === 1,
    'unter Atmen stehen die Atemübungen wie bisher, mit Kreis und „Anfangen“');
  check((await text('#view')).includes('Tiefes Ein- und Ausatmen kann laut gesund.bund.de die Entspannung fördern'),
    'der Kopfsatz der Atemübungen ist unverändert');
}

/* ---------- Die Schritte, ohne sie abzuwarten ---------- */

const muskel = await ablauf('muskel');
const sinne = await ablauf('sinne');
const koerper = await ablauf('koerper');
const waerme10 = await ablauf('waerme', 10);
const waerme30 = await ablauf('waerme', 30);

{
  const an = muskel.filter((s) => s.art === 'an');
  const los = muskel.filter((s) => s.art === 'los');
  check(an.length === 10 && los.length === 10, `Muskelentspannung: zehn Muskelgruppen (${an.length} an, ${los.length} los)`);
  check(an.every((s) => s.sek >= 5 && s.sek <= 7) && los.every((s) => s.sek >= 20 && s.sek <= 30),
    'jeweils 5–7 s anspannen und 20–30 s lösen');
  check(muskel.every((s, i) => s.art !== 'an' || muskel[i + 1].art === 'los'),
    'auf jedes Anspannen folgt das Lösen');
  check(summe(muskel) >= 6 * 60 && summe(muskel) <= 8 * 60, `Muskelentspannung dauert etwa 7 Minuten (${summe(muskel)} s)`);

  const zahlen = sinne.map((s) => (s.wort.match(/\b(fünf|vier|drei|zwei|eine) (Dinge|Sache)/) || [])[1]).filter(Boolean);
  check(zahlen.join() === 'fünf,vier,drei,zwei,eine', `5-4-3-2-1: der Reihe nach (${zahlen.join(', ')})`);
  check(/sehen/.test(sinne[1].wort) && /hören/.test(sinne[2].wort) && /spüren/.test(sinne[3].wort)
    && /riechen/.test(sinne[4].wort) && /schmecken/.test(sinne[5].wort), 'sehen, hören, spüren, riechen, schmecken');
  check(summe(sinne) >= 150 && summe(sinne) <= 210, `5-4-3-2-1 dauert etwa 3 Minuten (${summe(sinne)} s)`);

  const wo = (w) => koerper.findIndex((s) => s.wort.includes(w));
  check(wo('Füßen') > 0 && wo('Füßen') < wo('Knien') && wo('Knien') < wo('Bauch') && wo('Bauch') < wo('Gesicht')
    && wo('Gesicht') < wo('Scheitel'), 'Körperreise: von den Füßen bis zum Kopf');
  check(summe(koerper) >= 7 * 60 && summe(koerper) <= 9 * 60, `Körperreise dauert etwa 8 Minuten (${summe(koerper)} s)`);

  const timer = (a) => a.find((s) => s.art === 'timer');
  check(timer(waerme10).sek === 600 && timer(waerme30).sek === 1800, 'Wärme: der Timer hat 10 oder 30 Minuten');
  check(/nicht heiß/.test(waerme10[0].wort) && /Tuch/.test(waerme10[0].wort), 'Wärme: erst prüfen, ob es nicht zu heiß ist, und ein Tuch dazwischen');
  check((await ablauf('waerme', 7)).find((s) => s.art === 'timer').sek === 20 * 60, 'eine ungültige Minutenzahl wird die Vorgabe von 20');

  const alle = await page.evaluate(() => import('./js/ruhe.js').then((r) => r.RUHE.map((u) => [
    u.zweck, u.beschreibung, u.quelle || '', ...(u.hinweise || []), ...r.ruheAblauf(u, 20).map((s) => s.wort),
  ].join('\n'))));
  const zusammen = alle.join('\n');
  // „hebt und senkt sich" beim Atmen ist eine Beschreibung, kein Versprechen.
  check(!/hilft gegen|(?<!hebt und )\bsenkt|\bheilt|lindert|wirkt gegen/i.test(zusammen), 'kein Wirkversprechen in den Texten');
  check(!/\bSie\b|\bIhre?\b/.test(zusammen), 'du-Form, nirgends „Sie“');
  check(alle.every((t) => t.includes('…')), 'jede Übung führt mit „…“');
}

/* ---------- Jede Übung: Wahl, Start, zweiter Schritt, Beenden ---------- */

for (const [id, schritte] of [['muskel', muskel], ['sinne', sinne], ['koerper', koerper], ['waerme', waerme30]]) {
  await tippe(`[data-act="ruhe-art"][data-id="${id}"]`);
  check(await page.locator('[data-act="ruhe-art"].an').getAttribute('data-id') === id, `${id}: gewählt`);
  check(await page.locator('[data-act="atem-start"]').count() === 0 && await page.locator('[data-act="ruhe-start"]').count() === 1,
    `${id}: statt der Atemübung steht „Anfangen“ für diese Übung da`);
  if (id === 'waerme') await tippe('[data-act="waerme-minuten"][data-n="30"]');
  const vorher = await toene();
  await tippe('[data-act="ruhe-start"]');
  check(await page.locator('.ruhe-lauf').count() === 1, `${id}: die Übung läuft`);
  check(await page.locator('[data-act="ruhe-art"]').count() === 0 && await page.locator('.karte').count() === 0,
    `${id}: während sie läuft, keine Auswahl und keine Karten`);
  check(await page.locator('.ruhe-lauf button').count() === 1 && (await text('[data-act="ruhe-stopp"]')) === 'Beenden',
    `${id}: als einziger Knopf „Beenden“`);
  check(await text('#ruheWort') === schritte[0].wort.replace(/\s+/g, ' '), `${id}: der erste Schritt steht in großer Schrift da`);
  check(await text('#ruheSchritt') === `Schritt 1 von ${schritte.length}`, `${id}: der Fortschritt (${await text('#ruheSchritt')})`);
  check(await text('#ruheZeit') === `${schritte[0].sek} s`, `${id}: die verbleibende Zeit des Schritts (${await text('#ruheZeit')})`);
  check(await toene() > vorher, `${id}: beim Start kommt ein Ton`);
  if (id === 'muskel') await page.screenshot({ path: `${SHOT}/94-ruhe.png` });

  await page.clock.runFor(schritte[0].sek * 1000 - 3000);
  check(await text('#ruheZeit') === '3 s', `${id}: die Zeit läuft rückwärts (${await text('#ruheZeit')})`);
  const vorWechsel = await toene();
  await page.clock.runFor(3200);
  check(await text('#ruheWort') === schritte[1].wort.replace(/\s+/g, ' ') && await text('#ruheSchritt') === `Schritt 2 von ${schritte.length}`,
    `${id}: nach ${schritte[0].sek} s kommt der zweite Schritt`);
  check(await toene() > vorWechsel, `${id}: beim Schrittwechsel kommt ein Ton`);
  const breite = await page.locator('#ruheBalken').evaluate((el) => parseFloat(el.style.width));
  check(breite > 0 && breite < 100, `${id}: der Balken zeigt den Fortschritt (${breite} %)`);

  await tippe('[data-act="ruhe-stopp"]');
  check(await page.locator('.ruhe-lauf').count() === 0 && await page.locator('[data-act="ruhe-start"]').count() === 1,
    `${id}: nach „Beenden“ steht wieder die Übung zur Wahl da`);
  check(await page.evaluate(() => import('./js/wach.js').then((m) => m.istWach())) === false,
    `${id}: die Bildschirmsperre ist wieder los`);
  const nachStopp = await toene();
  await page.clock.runFor(40000);
  check(await toene() === nachStopp, `${id}: nach „Beenden“ kommt kein Ton mehr`);
}

/* ---------- Muskelentspannung: anspannen und lösen ---------- */

await tippe('[data-act="ruhe-art"][data-id="muskel"]');
await tippe('[data-act="ruhe-start"]');
await page.clock.runFor((muskel[0].sek + muskel[1].sek) * 1000 + 100);
check(/Fäusten/.test(await text('#ruheWort')) && await text('#ruheZeit') === '6 s', 'Muskelentspannung: Fäuste machen, 6 s');
await page.clock.runFor(6000);
check(/loslassen/.test(await text('#ruheWort')) && await text('#ruheZeit') === '25 s', 'dann loslassen, 25 s');
await tippe('[data-act="ruhe-stopp"]');

/* ---------- 5-4-3-2-1 bis zum Ende ---------- */

await tippe('[data-act="ruhe-art"][data-id="sinne"]');
const vorSinne = await toene();
await tippe('[data-act="ruhe-start"]');
await page.clock.runFor(summe(sinne) * 1000 + 1000);
check(await page.locator('.ruhe-lauf').count() === 0, '5-4-3-2-1 endet von selbst nach etwa 3 Minuten');
check((await text('#view')).includes('5-4-3-2-1 Sinne') && await page.locator('[data-act="ruhe-start"]').count() === 1,
  'danach steht die Übung wieder zur Wahl da');
// Sieben Schritte mit je einem Ton, dazu der Schlussklang aus drei.
check(await toene() - vorSinne === sinne.length + 3, `ein Ton je Schritt und der Schlussklang (${await toene() - vorSinne})`);

/* ---------- Wärme: Hinweise und Timer ---------- */

await tippe('[data-act="ruhe-art"][data-id="waerme"]');
{
  const karte = await text('#view');
  check(/Nicht zu heiß/.test(karte) && /Tuch zwischen Haut und Wärme/.test(karte), 'Wärme: „Nicht zu heiß“ und das Tuch stehen vor dem Start da');
  check(/wenig oder anders spürst/.test(karte) && /entzündete, gereizte oder verletzte Haut/.test(karte),
    'Wärme: nicht bei herabgesetztem Gefühl und nicht auf entzündeter Haut');
  check(/sehr stark.*warte nicht ab, sondern lass die Ursache ärztlich abklären/.test(karte),
    'Wärme: bei sehr starken oder ungewohnten Schmerzen ärztlich abklären');
  check(!/lindern|hilft gegen/.test(karte), 'Wärme: ohne Wirkversprechen');
}
for (const n of [10, 20, 30]) {
  await tippe(`[data-act="waerme-minuten"][data-n="${n}"]`);
  check(await page.locator('[data-act="waerme-minuten"].an').getAttribute('data-n') === String(n)
    && await text('#ruheDauer') === `Etwa ${n + 1} Minuten`, `Wärme: ${n} Minuten gewählt, etwa ${n + 1} Minuten insgesamt`);
}
await tippe('[data-act="waerme-minuten"][data-n="10"]');
await tippe('[data-act="ruhe-start"]');
const bisTimer = waerme10[0].sek + waerme10[1].sek;
await page.clock.runFor(bisTimer * 1000 + 100);
check(/Die Wärme liegt/.test(await text('#ruheWort')) && await text('#ruheZeit') === '10:00',
  `Wärme: der Timer beginnt bei 10:00 (${await text('#ruheZeit')})`);
await page.clock.runFor(4 * 60 * 1000 + 30 * 1000);
check(await text('#ruheZeit') === '5:30', `Wärme: nach viereinhalb Minuten noch 5:30 (${await text('#ruheZeit')})`);
const vorEnde = await toene();
await page.clock.runFor(5 * 60 * 1000 + 30 * 1000);
check(/Die Zeit ist um/.test(await text('#ruheWort')), 'Wärme: nach 10 Minuten „Die Zeit ist um“');
check(await toene() > vorEnde, 'Wärme: mit einem Ton');
await page.clock.runFor(waerme10[3].sek * 1000 + 500);
check(await page.locator('.ruhe-lauf').count() === 0, 'Wärme: danach endet die Übung');

/* ---------- Reiterwechsel beendet ---------- */

await tippe('[data-act="ruhe-start"]');
await tippe('[data-act="tab"][data-tab="heute"]');
const nachWechsel = await toene();
await page.clock.runFor(60000);
check(await toene() === nachWechsel, 'beim Wechseln des Reiters hört die Übung auf');

/* ---------- Ohne Ton ---------- */

await tippe('[data-act="tab"][data-tab="mehr"]');
check((await text('#view')).includes('Nur für die Übungen unter „Ruhe"'), 'unter „Mehr“ gilt der Ton für alle Übungen unter „Ruhe“');
await tippe('[data-act="ton"]');
await tippe('[data-act="tab"][data-tab="ruhe"]');
await tippe('[data-act="ruhe-art"][data-id="koerper"]');
check((await text('#view')).includes('Der Ton ist gerade aus'), 'ist der Ton aus, steht das da');
const stumm = await toene();
await tippe('[data-act="ruhe-start"]');
await page.clock.runFor((koerper[0].sek + 1) * 1000);
check(await toene() === stumm, 'und es kommt keiner');
check(await text('#ruheSchritt') === `Schritt 2 von ${koerper.length}`, 'die Übung läuft trotzdem weiter, nur still');
await tippe('[data-act="ruhe-stopp"]');

/* ---------- Atmen ist wieder wählbar ---------- */

await tippe('[data-act="ruhe-art"][data-id="atmen"]');
check(await page.locator('[data-act="atem-start"]').count() === 1 && await page.locator('[data-act="ruhe-start"]').count() === 0,
  'zurück auf Atmen stehen wieder die Atemübungen da');

check(fremd.length === 0, `keine Anfrage nach draußen${fremd.length ? `: ${fremd.join(' | ')}` : ''}`);
check(fehler.length === 0, `keine Fehler${fehler.length ? `: ${fehler.join(' | ')}` : ''}`);
await browser.close();
ende();
