/*
 * Wo die Tests hinschauen.
 *
 * Einmal hier statt eines festen Pfades in jeder Datei, und jede Angabe lässt
 * sich per Umgebungsvariable überschreiben. Das ist der Unterschied zwischen
 * einem Skript und einem Test, der auch anderswo läuft.
 */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

/** Wurzel des Projekts – zwei Ebenen über dieser Datei. */
export const ROOT = process.env.BAUCHBUCH_ROOT
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Die App über einen Webserver. Ohne den gibt es keine Module und keinen Worker. */
export const URL = process.env.BAUCHBUCH_URL || 'http://127.0.0.1:8199/index.html';

/**
 * Zweiter Server für den Aktualisierungstest. Er liefert dieselben Dateien mit
 * einer Haltbarkeit aus, wie GitHub Pages es tut – sonst prüft der Test nicht,
 * was in der Praxis schiefgeht.
 */
export const CACHE_URL = process.env.BAUCHBUCH_URL_CACHE || 'http://127.0.0.1:8200/index.html';

/** Die Ein-Datei-Fassung, direkt vom Dateisystem. */
export const EINZEL = process.env.BAUCHBUCH_EINZEL
  || pathToFileURL(path.join(ROOT, 'dist', 'bauchbuch.html')).href;

/** Wohin Bildschirmfotos und Browserprofile gehen. */
export const ABLAGE = process.env.BAUCHBUCH_ABLAGE || path.join(ROOT, '.testlauf');
mkdirSync(ABLAGE, { recursive: true });
export const SHOT = ABLAGE;

/** Ein eigenes, frisches Browserprofil je Test. */
export function profil(name) {
  const p = path.join(ABLAGE, `profil-${name}`);
  mkdirSync(p, { recursive: true });
  return p;
}

/** Der Schlüssel, unter dem die App im localStorage liegt. */
export const KEY = 'bauchbuch.state.v1';

/** Handyformat – dafür ist die App gebaut. */
export const HANDY = { width: 414, height: 896 };

/**
 * Ein Datum, `n` Tage vor heute.
 *
 * Nötig für alles, was die App auf „heute" bezieht: Verlauf, Bericht,
 * beschwerdefreie Serie. Ein fest eingetragenes Datum wäre in zwei Wochen
 * außerhalb jedes Zeitraums, und der Test würde grün bleiben, obwohl er nichts
 * mehr prüft.
 */
export function vorTagen(n) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - n);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Die immer gleiche Vorrede: Prüfungen zählen und den Rückgabewert setzen.
 * tests/lauf.mjs zählt die Zeilen mit, deshalb ist das Format festgelegt.
 */
export function pruefer() {
  const stand = { fails: 0 };
  const check = (bedingung, text) => {
    console.log(`${bedingung ? 'OK  ' : 'FAIL'} ${text}`);
    if (!bedingung) { stand.fails += 1; process.exitCode = 1; }
  };
  const ende = () => console.log(`\n${stand.fails ? `${stand.fails} FEHLER` : 'alle Prüfungen bestanden'}`);
  return { check, ende, stand };
}

/*
 * Das Pop-up „Neu in Body Check“ (js/neu.js) legt sich beim Öffnen über jedes
 * Tagebuch mit Einträgen, auf dem es noch nicht gezeigt wurde – also über
 * fast jeden Test. Deshalb steht in jedem Browser, den ein Test startet, der
 * Gerätespeicher vorab auf „schon gezeigt“, weit über jeder künftigen
 * Fassung: Hier, an einer Stelle, statt in jeder Datei.
 *
 * Gesetzt wird nur, wenn der Schlüssel fehlt, bei jedem Laden einer Seite
 * (addInitScript) – auch nach localStorage.clear() und einem Neuladen. Wer
 * das Pop-up prüft (tests/test-neu.mjs), ruft vor dem Start des Browsers
 * neuNichtVorbelegen() auf. Den Wert liest die App über NEU_SCHLUESSEL in
 * js/neu.js; steht dort ein anderer Name, erscheint das Pop-up in allen
 * Tests, und sie fallen auf.
 */
export const NEU_SCHLUESSEL = 'bodycheck.neu.gezeigt.v1';
export const NEU_SCHON_GEZEIGT = '9999';
let neuVorbelegen = true;
export function neuNichtVorbelegen() { neuVorbelegen = false; }

async function vorbelegen(ctx) {
  if (!neuVorbelegen) return ctx;
  await ctx.addInitScript(([k, v]) => {
    // Nicht auf file:// (Fassung 41): Dort verlor Chromium nach dem Zugriff aus
    // diesem Skript etwa jedes zweite Mal alles, was die Seite selbst gespeichert
    // hatte (tests/test-persist.mjs, Fall j in tests/test-auffrischen.mjs). Die
    // Einzeldatei-Tests brauchen die Vorbelegung nicht: Ihre Tagebücher sind neu
    // oder leer, und dort erscheint „Neu“ ohnehin nicht.
    if (location.protocol === 'file:') return;
    try { if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank, data: */ }
  }, [NEU_SCHLUESSEL, NEU_SCHON_GEZEIGT]);
  return ctx;
}

const echtLaunch = chromium.launch.bind(chromium);
const echtPersistent = chromium.launchPersistentContext.bind(chromium);
chromium.launch = async (...args) => {
  const browser = await echtLaunch(...args);
  const echtNewContext = browser.newContext.bind(browser);
  // browser.newPage() legt seinen Kontext über this.newContext() an – auch
  // der bekommt es also.
  browser.newContext = async (...a) => vorbelegen(await echtNewContext(...a));
  return browser;
};
chromium.launchPersistentContext = async (...args) => vorbelegen(await echtPersistent(...args));

/*
 * Fassung 41: Steht ein Mittel an einem Tag schon, fragt die App vor dem
 * Eintragen „Noch eine Einnahme eintragen?“ (#doppelt-dialog). Tests, die eine
 * zweite Einnahme bewusst eintragen, bestätigen mit dieser Hilfe – erst nach
 * der Sperre gegen den Doppeltipp (NACHTIPP_MS in js/app.js). Zurück kommt der
 * Text der Frage, oder '' wenn keine stand. Die Frage selbst prüfen
 * tests/test-standardmittel.mjs und tests/test-doppelt.mjs.
 */
export async function nochEine(page, { warte = 250 } = {}) {
  await page.waitForTimeout(warte);
  if (!(await page.locator('#doppelt-dialog').count())) return '';
  const text = await page.locator('#doppelt-text').innerText();
  await page.waitForTimeout(550);
  await page.locator('#doppelt-ja').click();
  await page.waitForTimeout(250);
  return text;
}
