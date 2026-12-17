/*
 * Der Bericht für die Praxis als PDF (Fassung 42).
 *
 * Geprüft mit erfundenen Tagebüchern:
 * - die Datei (js/pdf.js, js/bericht-pdf.js): gültiger Aufbau (Kopf, xref,
 *   Seitenzahl), Text auf den Seiten, Fußzeile auf jeder Seite, nirgends
 *   NaN oder undefined; mit pdftotext gegengelesen, wo es das gibt
 * - dieselben Zahlen und Worte wie der Textbericht: Jede Zeile der
 *   wörtlich übernommenen Abschnitte steht so im PDF
 * - keine Empfehlung: kein „nimm“, „empfohlen“, „hilft gegen“
 * - leeres Tagebuch (eine Seite) und ein langes über 90 Tage (Seitenumbrüche
 *   in der Tagestabelle, jeder Tag mit Einträgen steht drin)
 * - in der App: „Als PDF teilen“ ruft navigator.share mit einer Datei vom Typ
 *   application/pdf, noch im Tipp; ohne Teilen von Dateien gibt es sie als
 *   Download – auch in dist/bauchbuch.html, und ohne eine Anfrage nach draußen
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import {
  URL, EINZEL, KEY, HANDY, NEU_SCHLUESSEL, NEU_SCHON_GEZEIGT, vorTagen, pruefer,
} from './umgebung.mjs';
import { tagebuch, isoPlus, GRUNDDATUM } from './rechnungen.mjs';
import { arztBericht } from '../js/bericht.js';
import {
  berichtPdf, berichtPdfDaten, berichtPdfName, berichtAbschnitte, berichtSpanneKurz,
  BERICHT_PDF_FUSS, BERICHT_PDF_TITEL,
} from '../js/bericht-pdf.js';
import { Pdf, winAnsi } from '../js/pdf.js';

const { check, ende } = pruefer();

/* ---------- Hilfen ---------- */

const WIN_HOCH = { 0x80: '€', 0x84: '„', 0x85: '…', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—' };

/** Die Texte aller (…) Tj, je Seite, zurück in Zeichen. */
function pdfSeiten(bytes) {
  const roh = Buffer.from(bytes).toString('latin1');
  const stroeme = [...roh.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => m[1]);
  return stroeme.map((st) => {
    const teile = [];
    st.replace(/\(((?:\\.|[^\\)])*)\) Tj/g, (_, s) => {
      const t = s.replace(/\\([0-7]{3}|.)/g, (m, x) => (x.length === 3 ? String.fromCharCode(parseInt(x, 8)) : x));
      teile.push([...t].map((c) => WIN_HOCH[c.charCodeAt(0)] || c).join(''));
      return '';
    });
    return teile;
  });
}

/** Aufbau: Kopf, Ende, xref zeigt auf jedes Objekt, Seitenzahl, nur ASCII im Inhalt. */
function aufbau(bytes) {
  const roh = Buffer.from(bytes).toString('latin1');
  const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(roh)?.[1]);
  const xref = roh.slice(start);
  const kopf = /^xref\n0 (\d+)\n/.exec(xref);
  if (!kopf) return { gut: false, grund: 'kein xref' };
  const eintraege = xref.split('\n').slice(3, 2 + Number(kopf[1]));
  const falsch = eintraege.map((z, i) => [Number(z.slice(0, 10)), i + 1])
    .filter(([o, nr]) => !roh.startsWith(`${nr} 0 obj\n`, o));
  const seiten = (roh.match(/\/Type \/Page /g) || []).length;
  const count = Number(/\/Count (\d+)/.exec(roh)?.[1]);
  const nachKopf = [...roh.slice(16)].some((c) => c.charCodeAt(0) > 126);
  return {
    gut: roh.startsWith('%PDF-1.4\n') && !falsch.length && seiten === count && !nachKopf,
    seiten,
    grund: falsch.length ? `xref falsch bei ${falsch.map((f) => f[1]).join()}` : (nachKopf ? 'Bytes über 126 im Inhalt' : ''),
  };
}

let pdftotext = false;
try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); pdftotext = true; } catch { pdftotext = false; }
const ordner = mkdtempSync(join(tmpdir(), 'bc-bericht-pdf-'));
function gegenlesen(bytes, name) {
  if (!pdftotext) return null;
  const datei = join(ordner, name);
  writeFileSync(datei, bytes);
  try {
    return execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', datei, '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    return `FEHLER ${e.message}`;
  }
}

const KAPUTT = /NaN|undefined|Infinity|\[object|\bnull\b/;
const EMPFEHLUNG = /\bnimm\b|\bnehmen Sie\b|empfohlen|empfehle|hilft gegen|sollten Sie/i;

/* ---------- Ein erfundenes Tagebuch über 30 Tage ---------- */

const BIS = '2026-11-30';
const VON = isoPlus(BIS, -29);
function seeded(bis, n) {
  const eintraege = [];
  const tage = {};
  for (let t = 0; t < n; t++) {
    const am = isoPlus(bis, -t);
    if (t % 7 === 6) continue; // ein Tag je Woche ohne Eintrag
    eintraege.push({ id: `m${t}`, am, um: '12:00', art: 'essen', was: 'Mittag', tags: t % 2 ? ['kaffee'] : [], portion: 'normal' });
    eintraege.push({ id: `a${t}`, am, um: '18:30', art: 'essen', was: 'Abendbrot', tags: [], portion: 'normal' });
    if (t % 2) {
      eintraege.push({
        id: `w${t}`, am, um: '13:30', art: 'beschwerde', staerke: 3 + (t % 6), arten: ['brennen'],
        ...(t % 3 === 0 ? { wann: ['liegen'] } : {}), ...(t % 5 === 0 ? { umstaende: ['stress'] } : {}),
      });
    }
    if (t % 4 === 0) eintraege.push({ id: `b${t}`, am, um: '21:00', art: 'beschwerde', staerke: 2, arten: ['blaehung'] });
    eintraege.push({ id: `p${t}`, am, um: '07:00', art: 'medikament', mittel: 'Pantoprazol', dosis: '20 mg' });
    if (t % 9 === 0) eintraege.push({ id: `k${t}`, am, um: '16:00', art: 'kopf', staerke: 5 });
    if (t % 9 === 0) eintraege.push({ id: `i${t}`, am, um: '16:10', art: 'medikament', mittel: 'Ibuprofen', dosis: '400 mg' });
    if (t % 3 === 0) eintraege.push({ id: `s${t}`, am, um: '08:00', art: 'stuhl', form: 4 });
    if (t >= 20 && t <= 23) tage[am] = { blutung: 2 };
  }
  eintraege.push({ id: 'n1', am: isoPlus(bis, -2), um: '22:00', art: 'notiz', text: 'Viel Stress im Büro.' });
  return { eintraege, tage, fenster: 4, mindestFaelle: 5, termine: [], standardMittel: [] };
}

const STAND = seeded(BIS, 30);
const DATUM = new Date('2026-11-30T15:00:00');

/* ---------- Der PDF-Schreiber ---------- */

check(winAnsi('Apfel 🍎 rot') === 'Apfel rot' && winAnsi('a → b') === 'a -> b', 'WinAnsi: Emoji fallen weg, → wird ->');
check(winAnsi(winAnsi('a – „b“')) === winAnsi('a – „b“'), 'WinAnsi zweimal angewandt ändert nichts (umbrochene Zeilen behalten – und „“)');
check(winAnsi('A  B', false) === 'A  B' && winAnsi('A  B') === 'A B', 'mehrere Leerzeichen bleiben nur in Courier stehen');
check(winAnsi('≈ 1,4 l') === 'ca. 1,4 l', '„≈ 1,4 l“ wird „ca. 1,4 l“');
const probe = new Pdf();
check(Math.abs(probe.breite('Haferflocken', 10) - 56.13) < 0.01 && probe.breite('abc', 10, false, true) === 18,
  'Breiten nach den Adobe-Metriken, Courier 600/1000');

/* ---------- 1. Ein Monat ---------- */

const bytes = berichtPdf(STAND, VON, BIS, { datum: DATUM });
const a = aufbau(bytes);
check(Buffer.from(bytes.slice(0, 5)).toString('latin1') === '%PDF-', 'die Datei beginnt mit %PDF');
check(a.gut, `gültiger Aufbau: Kopf, xref, Seiten wie /Count (${a.seiten}) ${a.grund}`);
const seiten = pdfSeiten(bytes);
check(seiten.length === a.seiten && a.seiten === 5, `Überblick, Mittel, Auslöser und Tage auf ${a.seiten} Seiten (5 erwartet)`);
const text = seiten.map((s) => s.join('\n')).join('\n');
const daten = berichtPdfDaten(STAND, VON, BIS);
check(text.includes(BERICHT_PDF_TITEL), 'Titel „Body Check – Bericht für die Praxis“');
check(text.includes('Zeitraum: So, 1. November 2026 bis Mo, 30. November 2026 (30 Tage)'), 'der Zeitraum wie im Textbericht');
check(seiten.every((s, i) => s.includes(BERICHT_PDF_FUSS) && s.some((x) => x.endsWith(`Seite ${i + 1} von ${seiten.length}`))),
  'auf jeder Seite die Fußzeile „erstellt mit Body Check · keine Diagnose …“ und „Seite x von y“');
check(text.includes('Brennen') && text.includes('Blähungen'), 'die Beschwerden beim Namen');
check(text.includes('Pantoprazol 20 mg') && text.includes('Ibuprofen 400 mg'), 'die Mittel wie eingetragen');
check(text.includes('Viel Stress im Büro.'), 'die Notiz steht in der Tagestabelle');
check(text.includes('Beschwerden je Tag') && text.includes('Stärke an den eingetragenen Tagen')
  && text.includes('Beschwerden nach Art') && text.includes('Beschwerden nach Tageszeit'), 'Seite 1: die Grafiken');
check(text.includes('Wann und wobei') && text.includes('Im Liegen') && text.includes('nicht woran es liegt'),
  'Wann und wobei (Fassung 41) mit seinem Vorbehalt');
check(text.includes('Tage mit Periode') && text.includes('Periode: leicht'), 'die Periodentage als Kachel und in der Tabelle');
check(text.includes('Kopfschmerztage') && text.includes('Kopfschmerz – 5'), 'Kopfschmerz getrennt gezählt und je Tag');
const kaputt = seiten.flat().filter((x) => KAPUTT.test(x));
check(!kaputt.length, `nirgends NaN, undefined oder null (${kaputt.slice(0, 3).join(' | ')})`);
const empfiehlt = seiten.flat().filter((x) => EMPFEHLUNG.test(x));
check(!empfiehlt.length, `keine Empfehlung im PDF (${empfiehlt.slice(0, 3).join(' | ')})`);

// Dieselben Zahlen wie der Textbericht.
const tb = arztBericht(STAND, VON, BIS);
const z = daten.zahlen;
check(tb.includes(`Tage mit Eintragung        ${z.notierteTage} von ${z.tage}`)
  && seiten[0].includes(String(z.notierteTage)) && seiten[0].includes(`von ${z.tage}`),
`Tage mit Eintragung wie im Textbericht (${z.notierteTage} von ${z.tage})`);
check(tb.includes(`Tage mit Beschwerden       ${z.tageMitBeschwerden} (`) && seiten[0].includes(String(z.tageMitBeschwerden)),
  'Tage mit Beschwerden wie im Textbericht');
check(tb.includes(`Medikamenteneinnahmen      ${z.medikamente}`) && seiten[0].includes(String(z.medikamente)),
  'Medikamenteneinnahmen wie im Textbericht');
const pant = daten.mittel.find((m) => m.name === 'Pantoprazol');
check(tb.includes(`Pantoprazol 20 mg – ${pant.n} Mal`) && pant.tage.length === z.notierteTage,
  `Mittel gezählt wie im Textbericht (${pant.n} Mal an ${pant.tage.length} Tagen)`);
// Jede Zeile der wörtlich übernommenen Abschnitte steht so im PDF.
const alleZeilen = new Set(seiten.flat().map((x) => x.trim()));
const teile = berichtAbschnitte(tb);
const woertlich = teile.abschnitte.filter((x) => /^AUFFÄLLIG IM ZEITRAUM|^WIE LANGE NACH DEM ESSEN|^KRITERIEN|^STUHLGANG/.test(x.titel));
check(woertlich.length >= 2, `der Textbericht hat Abschnitte zum Vergleichen (${woertlich.map((x) => x.titel).join(', ')})`);
const fehlen = woertlich.flatMap((x) => x.zeilen.filter((zl) => zl.trim()
  && /\S {2,}\S/.test(x.zeilen.join('\n')) && !alleZeilen.has(zl.trim())));
check(!fehlen.length, `jede Zeile der Abschnitte mit Spalten steht wörtlich im PDF (${fehlen.slice(0, 2).join(' | ')})`);
const ganz = seiten.flat().join(' ').replace(/\s+/g, ' ');
const schluss = teile.schluss.join(' ').replace(/\s+/g, ' ').trim();
check(schluss.length > 100 && ganz.includes('gezählt, nicht gedeutet') && ganz.includes('stellt keine Diagnose'),
  'der Schluss des Textberichts („gezählt, nicht gedeutet“, „stellt keine Diagnose“) steht im PDF');
check(/Spielraum|zufällig|Zufall|vergleichbaren|verglichenen Merkmalen/.test(ganz) || !teile.abschnitte.some((x) => /^AUFFÄLLIG/.test(x.titel)),
  'bei Auffälligem auch der Satz zum Spielraum');
const gelesen = gegenlesen(bytes, 'monat.pdf');
if (gelesen !== null) {
  check(!gelesen.startsWith('FEHLER') && gelesen.includes('Bericht für die Praxis') && gelesen.includes('Pantoprazol'),
    'pdftotext öffnet die Datei und liest den Text');
}
check(berichtPdfName(VON, BIS) === 'body-check-bericht-2026-11-01-bis-2026-11-30.pdf' && berichtSpanneKurz(VON, BIS) === '1.–30.11.2026',
  'Dateiname ohne Umlaute, Zeitraum kurz für die Fußzeile');
check(arztBericht(STAND, VON, BIS) === tb, 'der Textbericht bleibt, wie er ist (zweimal gerechnet, gleich)');

/* ---------- 2. Leeres Tagebuch ---------- */

const leer = berichtPdf({ eintraege: [], tage: {} }, VON, BIS, { datum: DATUM });
const la = aufbau(leer);
const lt = pdfSeiten(leer).flat();
check(la.gut && la.seiten === 1, `leeres Tagebuch: eine gültige Seite (${la.seiten})`);
check(lt.includes('In diesem Zeitraum wurde nichts eingetragen.') && lt.includes(BERICHT_PDF_FUSS) && !lt.some((x) => KAPUTT.test(x)),
  'leeres Tagebuch: „nichts eingetragen“, Fußzeile, kein NaN');

/* ---------- 3. Lang: 90 Tage, mit Seitenumbrüchen ---------- */

const langStand = { ...tagebuch(29), standardMittel: [] };
const LV = isoPlus(GRUNDDATUM, -89);
const lang = berichtPdf(langStand, LV, GRUNDDATUM, { datum: DATUM });
const lA = aufbau(lang);
const lSeiten = pdfSeiten(lang);
check(lA.gut && lA.seiten >= 6, `90 Tage: gültig, auf ${lA.seiten} Seiten`);
const tabSeiten = lSeiten.filter((s) => s.includes('Notizen und anderes'));
check(tabSeiten.length >= 3, `die Tagestabelle läuft über ${tabSeiten.length} Seiten, mit Kopf auf jeder`);
const lDaten = berichtPdfDaten(langStand, LV, GRUNDDATUM);
const lText = lSeiten.flat();
// In der Tabelle steht das Datum als „01.11.“ unter dem Wochentag.
const fehltTag = lDaten.tageListe.filter((t) => !lText.includes(`${t.iso.slice(8, 10)}.${t.iso.slice(5, 7)}.`));
check(lDaten.tageListe.length > 60 && !fehltTag.length, `jeder der ${lDaten.tageListe.length} Tage mit Einträgen steht in der Tabelle (${fehltTag.slice(0, 3).map((t) => t.iso).join(', ')})`);
check(!lText.some((x) => KAPUTT.test(x)) && !lText.some((x) => EMPFEHLUNG.test(x)), '90 Tage: kein NaN, keine Empfehlung');
check(lSeiten.every((s, i) => s.some((x) => x.endsWith(`Seite ${i + 1} von ${lSeiten.length}`))), '90 Tage: Seitenzahlen stimmen');
const lGelesen = gegenlesen(lang, 'lang.pdf');
if (lGelesen !== null) check(!lGelesen.startsWith('FEHLER'), 'pdftotext öffnet auch die lange Datei');

/* ---------- 4. In der App ---------- */

const browser = await chromium.launch();
const fremd = [];
const fehler = [];
const UI = seeded(vorTagen(0), 30);

async function oeffne(adresse, { teilen = true } = {}) {
  const ctx = await browser.newContext({ viewport: HANDY, acceptDownloads: true });
  await ctx.addInitScript((mitTeilen) => {
    window.__geteilt = [];
    window.__imKlick = false;
    document.addEventListener('click', () => {
      window.__imKlick = true;
      setTimeout(() => { window.__imKlick = false; }, 0);
    }, true);
    if (mitTeilen) {
      navigator.canShare = (d) => !!(d && d.files && d.files.length);
      navigator.share = async (d) => {
        const imKlick = window.__imKlick;
        const f = d.files[0];
        const kopf = new Uint8Array(await f.slice(0, 5).arrayBuffer());
        window.__geteilt.push({
          name: f.name, typ: f.type, groesse: f.size, titel: d.title, imKlick,
          kopf: String.fromCharCode(...kopf),
        });
      };
    } else {
      navigator.canShare = () => false;
    }
  }, teilen);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fehler.push(e.message));
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith('http://127.0.0.1') && !u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) fremd.push(u);
  });
  await page.goto(adresse, { waitUntil: 'networkidle' });
  // „Neu in Body Check“ als gezeigt – auf file:// setzt umgebung.mjs das nicht.
  await page.evaluate(([k, s, nk, nv]) => {
    localStorage.setItem(k, JSON.stringify(s));
    localStorage.setItem(nk, nv);
  }, [KEY, { ...UI, begruesst: true, tab: 'mehr' }, NEU_SCHLUESSEL, NEU_SCHON_GEZEIGT]);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(200);
  return { ctx, page };
}

{
  const { ctx, page } = await oeffne(URL);
  check(await page.locator('[data-act="bericht-pdf"]').count() === 0,
    'die Karte „Für den Arzttermin“ bleibt, wie sie war: kein PDF-Knopf, bevor ein Zeitraum gewählt ist');
  await page.locator('[data-act="bericht"][data-n="30"]').click();
  await page.waitForTimeout(300);
  const knopf = page.locator('#bericht-karte [data-act="bericht-pdf"]');
  check(await knopf.count() === 1 && (await knopf.innerText()).trim() === 'Als PDF teilen', 'in der Karte des Berichts steht „Als PDF teilen“');
  check(await knopf.evaluate((el) => el.classList.contains('btn-primary')), 'als hervorgehobener Knopf');
  check(await knopf.getAttribute('data-von') === vorTagen(29) && await knopf.getAttribute('data-bis') === vorTagen(0),
    'für den Zeitraum des Berichts (Letzte 30 Tage)');
  check(await page.locator('#bericht-karte textarea.bericht').count() === 1 && await page.locator('[data-act="bericht-kopieren"]').count() === 1
    && await page.locator('[data-act="bericht-laden"]').count() === 1, 'der Textbericht mit „Kopieren“ und „Als Datei“ bleibt');
  await knopf.click();
  await page.waitForTimeout(400);
  const g = await page.evaluate(() => window.__geteilt);
  check(g.length === 1 && g[0].typ === 'application/pdf' && g[0].name.endsWith('.pdf') && g[0].kopf === '%PDF-' && g[0].groesse > 5000,
    `navigator.share bekommt eine Datei vom Typ application/pdf (${JSON.stringify(g[0] || {})})`);
  check(g.length === 1 && g[0].imKlick, 'und zwar noch im Tipp – ohne await davor (iOS)');
  check(g.length === 1 && g[0].titel === 'Body Check – Bericht für die Praxis', 'mit Titel');

  // Ein anderer Zeitraum: das PDF folgt ihm.
  await page.locator('[data-act="bericht"][data-n="90"]').click();
  await page.waitForTimeout(300);
  const neben = page.locator('.karte:has(textarea.bericht) [data-act="bericht-pdf"]');
  check(await neben.count() === 1 && await neben.getAttribute('data-von') === vorTagen(89),
    'neben dem Textbericht „Als PDF teilen“ für dessen Zeitraum (90 Tage)');
  await neben.click();
  await page.waitForTimeout(400);
  const g2 = await page.evaluate(() => window.__geteilt);
  check(g2.length === 2 && g2[1].name === `body-check-bericht-${vorTagen(89)}-bis-${vorTagen(0)}.pdf`, `und teilt ihn (${g2[1] && g2[1].name})`);
  await ctx.close();
}

{
  // Ohne Teilen von Dateien: herunterladen.
  const { ctx, page } = await oeffne(URL, { teilen: false });
  await page.locator('[data-act="bericht"][data-n="30"]').click();
  await page.waitForTimeout(300);
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 5000 }).catch(() => null),
    page.locator('#bericht-karte [data-act="bericht-pdf"]').click(),
  ]);
  const pfad = dl ? await dl.path() : null;
  const inhalt = pfad ? readFileSync(pfad) : null;
  check(!!dl && dl.suggestedFilename().endsWith('.pdf') && inhalt && inhalt.slice(0, 5).toString('latin1') === '%PDF-',
    `ohne Teilen von Dateien wird das PDF heruntergeladen (${dl ? dl.suggestedFilename() : 'kein Download'})`);
  await ctx.close();
}

{
  // Die Ein-Datei-Fassung kann es genauso.
  const { ctx, page } = await oeffne(EINZEL);
  await page.locator('[data-act="bericht"][data-n="30"]').click();
  await page.waitForTimeout(300);
  await page.locator('#bericht-karte [data-act="bericht-pdf"]').click();
  await page.waitForTimeout(400);
  const g = await page.evaluate(() => window.__geteilt);
  check(g.length === 1 && g[0].typ === 'application/pdf' && g[0].kopf === '%PDF-', 'auch in dist/bauchbuch.html');
  await ctx.close();
}

check(fremd.length === 0, `keine Anfrage nach draußen (${fremd.join(' | ')})`);
check(fehler.length === 0, `ohne Seitenfehler (${fehler.join(' | ')})`);
await browser.close();
ende();
