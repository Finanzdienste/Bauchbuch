/*
 * Erinnerungen zu den Mahlzeiten (Fassung 36) – die dritte Stelle, die nach
 * draußen spricht.
 *
 * Tobi, 15.12.2026: „Mach doch push benachrichtigungen wenn sie was eintragen
 * soll“ – auf die Frage, wann: „Zu den Mahlzeiten“.
 *
 * Von selbst passiert nichts: Erst wer unter „Mehr“ › „Erinnerungen“ einschaltet
 * und die Mitteilungen erlaubt, legt beim Push-Dienst seines Browsers ein Abo an.
 * Das geht mit drei Uhrzeiten und der Zeitzone an die Datenbankfunktion
 * bodycheck_erinnerung_melden; die Edge Function bodycheck-erinnerung schickt
 * zur Uhrzeit einen allgemeinen Satz („Mittagessen eingetragen? …“), sw.js
 * zeigt ihn. Mitgeschickt wird außerdem nur, welche der drei Mahlzeiten heute
 * schon eingetragen sind („morgens“, „mittags“, „abends“) – dann bleibt die
 * Erinnerung dafür aus. Nie, was gegessen wurde, nie eine Beschwerde.
 *
 * Wie js/briefkasten.js und js/teilen.js importiert dieses Modul store.js nicht:
 * Es bekommt die Einträge des Tages übergeben. Der Zustand liegt in einem
 * eigenen Schlüssel – das Abo gehört zu diesem Gerät und zieht nicht mit einer
 * Sicherung um. Auf dem iPhone geht es nur in der App vom Home-Bildschirm.
 */

const ERINNERN_FUNKTION = 'https://vjyohppohmvhhxgwouti.supabase.co/functions/v1/bodycheck-erinnerung';
const ERINNERN_MELDEN = 'https://vjyohppohmvhhxgwouti.supabase.co/rest/v1/rpc/bodycheck_erinnerung_melden';
const ERINNERN_OEFFENTLICH = 'sb_publishable_wTUNShIKMFjCOmZzQuuN-A_vFHPkKUI';
const ERINNERN_SCHLUESSEL = 'bauchbuch.erinnern.v1';
export const ERINNERN_STANDARD = ['08:30', '12:30', '18:30'];
export const ERINNERN_NAMEN = ['Frühstück', 'Mittagessen', 'Abendessen'];
const ERINNERN_SLOTS = ['morgens', 'mittags', 'abends'];
const UHR = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

function erinnernLesen() {
  try {
    const z = JSON.parse(localStorage.getItem(ERINNERN_SCHLUESSEL) || 'null') || {};
    const zeiten = Array.isArray(z.zeiten) && z.zeiten.length === 3 && z.zeiten.every((u) => UHR.test(u)) ? z.zeiten : ERINNERN_STANDARD;
    return { an: z.an === true, zeiten, kennung: /^[a-z0-9]{20,40}$/.test(z.kennung || '') ? z.kennung : '', gemeldet: typeof z.gemeldet === 'string' ? z.gemeldet : '' };
  } catch {
    return { an: false, zeiten: ERINNERN_STANDARD, kennung: '', gemeldet: '' };
  }
}
function erinnernSchreiben(z) { try { localStorage.setItem(ERINNERN_SCHLUESSEL, JSON.stringify(z)); } catch { /* voll oder gesperrt */ } }

/** { an, zeiten } – für die Anzeige. */
export const erinnernZustand = () => { const z = erinnernLesen(); return { an: z.an, zeiten: z.zeiten }; };

/** Was im Weg steht: '' oder ein Satz. */
export function erinnernHindernis({ ios = false } = {}) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return ios ? 'Auf dem iPhone geht das erst, wenn Body Check auf dem Home-Bildschirm liegt und von dort geöffnet wird.'
      : 'Dieser Browser kann keine Mitteilungen.';
  }
  if (Notification.permission === 'denied') {
    return ios ? 'Mitteilungen sind für Body Check ausgeschaltet. Wieder erlauben: iPhone-Einstellungen › Mitteilungen › Body Check.'
      : 'Mitteilungen sind für diese Seite blockiert – in den Einstellungen der Seite wieder erlauben.';
  }
  return '';
}

/** Welche Mahlzeiten an diesem Tag schon eingetragen sind – nur die Tageszeit. */
export function erinnernErledigt(eintraege, tag) {
  const aus = new Set();
  for (const e of eintraege || []) {
    if (!e || e.art !== 'essen' || e.am !== tag) continue;
    const m = /^(\d{2}):(\d{2})$/.exec(e.um || '');
    if (!m) continue;
    const min = Number(m[1]) * 60 + Number(m[2]);
    aus.add(min < 11 * 60 ? 'morgens' : min < 16 * 60 ? 'mittags' : 'abends');
  }
  return ERINNERN_SLOTS.filter((s) => aus.has(s));
}

const bytes = (b64url) => {
  const t = b64url.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));
};
const zeitzone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin'; } catch { return 'Europe/Berlin'; } };
function neueKennung() {
  const zeichen = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => zeichen[b % zeichen.length]).join('');
}
async function mitFrist(tun, ms = 12000) {
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), ms);
  try { return await tun(abbruch.signal); } finally { clearTimeout(uhr); }
}
async function erinnernSchicken(rumpf, holen) {
  const r = await mitFrist((signal) => holen(ERINNERN_MELDEN, {
    method: 'POST', headers: { 'content-type': 'application/json', apikey: ERINNERN_OEFFENTLICH }, body: JSON.stringify(rumpf), signal,
  }));
  if (!r.ok) throw new Error(`Der Server hat nicht angenommen (${r.status}).`);
}
async function aboHolen(holen) {
  const reg = await navigator.serviceWorker.ready;
  let abo = await reg.pushManager.getSubscription();
  if (abo) return abo;
  const j = await mitFrist(async (signal) => { const r = await holen(ERINNERN_FUNKTION, { signal }); return r.ok ? r.json() : null; });
  if (!j || !/^[A-Za-z0-9_-]{87}$/.test(j.oeffentlich || '')) throw new Error('Der Server gibt gerade keinen Schlüssel für Mitteilungen.');
  abo = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(j.oeffentlich) });
  return abo;
}
const alsJson = (abo) => { const j = abo.toJSON(); return { endpoint: j.endpoint, keys: j.keys }; };

/** Einschalten – nur nach einem Tipp. Wirft mit einem Satz, wenn es nicht geht. */
export async function erinnernEin(zeiten, eintraege, tag, { ios = false, holen = (...a) => fetch(...a) } = {}) {
  const h = erinnernHindernis({ ios });
  if (h) throw new Error(h);
  if (navigator.onLine === false) throw new Error('Zum Einschalten braucht es einmal Netz.');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Ohne Erlaubnis keine Mitteilungen.');
  let abo;
  try { abo = await aboHolen(holen); } catch (e) {
    throw new Error(/Schlüssel/.test(e && e.message ? e.message : '') ? e.message : 'Das hat nicht geklappt. Ist das Handy online? Dann gleich noch einmal.');
  }
  const z = erinnernLesen();
  z.kennung = z.kennung || neueKennung();
  z.zeiten = Array.isArray(zeiten) && zeiten.length === 3 && zeiten.every((u) => UHR.test(u)) ? zeiten : z.zeiten;
  const erledigt = erinnernErledigt(eintraege, tag);
  try {
    await erinnernSchicken({ p_kennung: z.kennung, p_an: true, p_abo: alsJson(abo), p_zeiten: z.zeiten, p_tz: zeitzone(), p_tag: tag, p_erledigt: erledigt }, holen);
  } catch { throw new Error('Der Server ist gerade nicht erreichbar. Gleich noch einmal versuchen.'); }
  z.an = true;
  z.gemeldet = `${tag}|${erledigt.join(',')}|${z.zeiten.join(',')}`;
  erinnernSchreiben(z);
}

/** Ausschalten: sofort aus; beim Server abmelden und das Abo aufgeben, soweit erreichbar. */
export async function erinnernAus({ holen = (...a) => fetch(...a) } = {}) {
  const z = erinnernLesen();
  erinnernSchreiben({ ...z, an: false, gemeldet: '' });
  try { if (z.kennung) await erinnernSchicken({ p_kennung: z.kennung, p_an: false }, holen); } catch { /* ohne Abo kommt ohnehin nichts an */ }
  try {
    const reg = await navigator.serviceWorker.ready;
    const abo = await reg.pushManager.getSubscription();
    if (abo) await abo.unsubscribe();
  } catch { /* kein Abo */ }
}

/** Andere Uhrzeiten: nur ablegen, wenn eingeschaltet. */
export async function erinnernZeiten(zeiten, eintraege, tag, { holen = (...a) => fetch(...a) } = {}) {
  const z = erinnernLesen();
  if (!(Array.isArray(zeiten) && zeiten.length === 3 && zeiten.every((u) => UHR.test(u)))) return false;
  z.zeiten = zeiten;
  erinnernSchreiben(z);
  if (!z.an) return true;
  const reg = await navigator.serviceWorker.ready;
  const abo = await reg.pushManager.getSubscription();
  if (!abo) return false;
  const erledigt = erinnernErledigt(eintraege, tag);
  await erinnernSchicken({ p_kennung: z.kennung, p_an: true, p_abo: alsJson(abo), p_zeiten: zeiten, p_tz: zeitzone(), p_tag: tag, p_erledigt: erledigt }, holen);
  erinnernSchreiben({ ...z, gemeldet: `${tag}|${erledigt.join(',')}|${zeiten.join(',')}` });
  return true;
}

/** Den Stand des Tages nachschicken, wenn er sich geändert hat. Wirft nie. */
export async function erinnernStand(eintraege, tag, { holen = (...a) => fetch(...a) } = {}) {
  const z = erinnernLesen();
  if (!z.an || !z.kennung) return false;
  const erledigt = erinnernErledigt(eintraege, tag);
  const abdruck = `${tag}|${erledigt.join(',')}|${z.zeiten.join(',')}`;
  if (abdruck === z.gemeldet) return false;
  try {
    await erinnernSchicken({ p_kennung: z.kennung, p_an: true, p_tag: tag, p_erledigt: erledigt, p_tz: zeitzone() }, holen);
    erinnernSchreiben({ ...z, gemeldet: abdruck });
    return true;
  } catch { return false; }
}

/** Eine Probe-Mitteilung jetzt gleich. */
export async function erinnernProbe({ holen = (...a) => fetch(...a) } = {}) {
  const z = erinnernLesen();
  if (!z.an || !z.kennung) return 'Erst einschalten.';
  try {
    const r = await mitFrist((signal) => holen(ERINNERN_FUNKTION, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ art: 'probe', kennung: z.kennung }), signal,
    }));
    if (r.ok) return 'Probe ist unterwegs.';
    if (r.status === 429) return 'Für heute genug Proben.';
    return 'Die Probe kam nicht durch. Einmal aus- und wieder einschalten.';
  } catch { return 'Kein Netz – später noch einmal.'; }
}
