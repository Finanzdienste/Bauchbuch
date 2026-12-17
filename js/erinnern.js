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
 *
 * ALLE X TAGE (Fassung 41). Dazu eine eigene, frei benannte Erinnerung, die
 * alle 7 bis 90 Tage zur gewählten Uhrzeit kommt – für alle, die etwas in
 * festen Abständen brauchen, etwa eine Spritze alle vier Wochen. Aus, bis man
 * sie einschaltet; Ausschalten nimmt sie beim Server heraus. Sie hängt nicht
 * an den Mahlzeiten: Jede der beiden lässt sich allein ein- und ausschalten,
 * beide teilen sich das Abo dieses Geräts. Mitgeschickt werden Abstand,
 * Uhrzeit, der Tag der nächsten Erinnerung und der eigene Text (höchstens
 * INTERVALL_TEXT_MAX Zeichen). Den Text prüft auch die Datenbankfunktion
 * (Länge, keine Steuerzeichen); an den Push-Dienst geht er verschlüsselt wie
 * jede Mitteilung (aes128gcm, webpush.js der Edge Function). Er steht danach
 * beim Server – was man dort hineinschreibt, entscheidet man selbst; die
 * Vorgabe sagt nichts über eine bestimmte Behandlung.
 *
 * Die neuen Felder gehen nur mit, wenn die Erinnerung „Alle X Tage“ an ist
 * oder die Mahlzeiten aus sind. So bleibt die Anmeldung für die Mahlzeiten
 * dieselbe wie bis zur Fassung 40, auch bevor die Datenbank die neuen
 * Parameter kennt (Migration in der Ablage des Servers).
 *
 * ERINNERUNG ANS REZEPT (Fassung 43). Wer unter „Meine Mittel“ einen Vorrat
 * einträgt (js/rezept.js), kann sich hier daran erinnern lassen, wenn ein
 * Rezept fällig wird. An den Server geht dafür genau ein Datum: der früheste
 * Tag, ab dem für irgendein Mittel „Neues Rezept holen“ gilt (p_rezept_tag) –
 * nie, welches Mittel, nie wie viele. Ab diesem Tag kommt um 9 Uhr ein
 * allgemeiner Satz, einmal am Tag, bis die App ein neues Datum schickt (etwa
 * nach „＋ Neue Packung“) oder keins mehr. Den Tag rechnet die App; dieses
 * Modul bekommt ihn übergeben und kennt den Speicher weiter nicht.
 * p_rezept_tag geht nur mit, solange die Erinnerung ans Rezept an ist – bis
 * dahin bleibt jede Anmeldung, wie sie war, auch beim Server der Fassung 41.
 */

const ERINNERN_FUNKTION = 'https://vjyohppohmvhhxgwouti.supabase.co/functions/v1/bodycheck-erinnerung';
const ERINNERN_MELDEN = 'https://vjyohppohmvhhxgwouti.supabase.co/rest/v1/rpc/bodycheck_erinnerung_melden';
const ERINNERN_OEFFENTLICH = 'sb_publishable_wTUNShIKMFjCOmZzQuuN-A_vFHPkKUI';
const ERINNERN_SCHLUESSEL = 'bauchbuch.erinnern.v1';
export const ERINNERN_STANDARD = ['08:30', '12:30', '18:30'];
export const ERINNERN_NAMEN = ['Frühstück', 'Mittagessen', 'Abendessen'];
const ERINNERN_SLOTS = ['morgens', 'mittags', 'abends'];
const UHR = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

/* Alle X Tage: Vorgaben und Grenzen – dieselben prüft bodycheck_erinnerung_melden. */
export const INTERVALL_TAGE_MIN = 7;
export const INTERVALL_TAGE_MAX = 90;
export const INTERVALL_VORGABE = { tage: 28, uhr: '09:00', text: 'Zeit für deine Spritze' };
export const INTERVALL_TEXT_MAX = 80;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Ein eigener Text, wie er gespeichert und geschickt wird: ohne Steuerzeichen, gekürzt. */
export function intervallText(t) {
  const sauber = String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(sauber).slice(0, INTERVALL_TEXT_MAX).join('').trim();
}

/** Die Einstellungen von „Alle X Tage“ geprüft – oder null, wenn etwas nicht passt. */
export function intervallPruefen(roh) {
  if (!roh || typeof roh !== 'object') return null;
  const tage = Number(roh.tage);
  if (!Number.isInteger(tage) || tage < INTERVALL_TAGE_MIN || tage > INTERVALL_TAGE_MAX) return null;
  if (!UHR.test(String(roh.uhr || ''))) return null;
  if (!ISO.test(String(roh.start || ''))) return null;
  const text = intervallText(roh.text) || INTERVALL_VORGABE.text;
  return { tage, uhr: roh.uhr, text, start: roh.start };
}

function erinnernLesen() {
  try {
    const z = JSON.parse(localStorage.getItem(ERINNERN_SCHLUESSEL) || 'null') || {};
    const zeiten = Array.isArray(z.zeiten) && z.zeiten.length === 3 && z.zeiten.every((u) => UHR.test(u)) ? z.zeiten : ERINNERN_STANDARD;
    const iv = intervallPruefen(z.intervall);
    return {
      an: z.an === true,
      zeiten,
      kennung: /^[a-z0-9]{20,40}$/.test(z.kennung || '') ? z.kennung : '',
      gemeldet: typeof z.gemeldet === 'string' ? z.gemeldet : '',
      intervall: iv ? { ...iv, an: z.intervall.an === true } : null,
      rezept: rezeptLesen(z.rezept),
    };
  } catch {
    return { an: false, zeiten: ERINNERN_STANDARD, kennung: '', gemeldet: '', intervall: null, rezept: rezeptLesen(null) };
  }
}

/** Die Erinnerung ans Rezept: { an, tag } – `tag` ist das zuletzt gemeldete Datum oder ''. */
function rezeptLesen(roh) {
  const r = roh && typeof roh === 'object' ? roh : {};
  return { an: r.an === true, tag: ISO.test(String(r.tag || '')) ? r.tag : '' };
}
const rezeptAn = (z) => !!(z.rezept && z.rezept.an);
function erinnernSchreiben(z) { try { localStorage.setItem(ERINNERN_SCHLUESSEL, JSON.stringify(z)); } catch { /* voll oder gesperrt */ } }

/** { an, zeiten, intervall } – für die Anzeige. `intervall` ist null oder { an, tage, uhr, text, start }. */
export const erinnernZustand = () => {
  const z = erinnernLesen();
  return { an: z.an, zeiten: z.zeiten, intervall: z.intervall, rezept: z.rezept };
};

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

/*
 * Der volle Rumpf einer Anmeldung. Die Parameter für „Alle X Tage“ und
 * p_mahlzeiten nur, wenn sie etwas sagen (siehe oben): Mahlzeiten an und
 * „Alle X Tage“ aus ist genau die Anmeldung der Fassung 40.
 */
function anmeldung(z, abo, tag, erledigt) {
  const rumpf = { p_kennung: z.kennung, p_an: true, p_abo: alsJson(abo), p_zeiten: z.zeiten, p_tz: zeitzone(), p_tag: tag || null, p_erledigt: erledigt };
  const iv = z.intervall && z.intervall.an ? z.intervall : null;
  if (!z.an) rumpf.p_mahlzeiten = false;
  if (iv) {
    Object.assign(rumpf, {
      p_intervall_tage: iv.tage, p_intervall_uhr: iv.uhr, p_intervall_text: iv.text, p_intervall_start: iv.start,
    });
  }
  // Fassung 43: nur ein Datum, und nur, wenn die Erinnerung ans Rezept an ist.
  if (rezeptAn(z)) rumpf.p_rezept_tag = z.rezept.tag || null;
  return rumpf;
}

/** Abo holen (nach Erlaubnis), mit den Sätzen für die Anzeige. */
async function aboMitErlaubnis(ios, holen) {
  const h = erinnernHindernis({ ios });
  if (h) throw new Error(h);
  if (navigator.onLine === false) throw new Error('Zum Einschalten braucht es einmal Netz.');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Ohne Erlaubnis keine Mitteilungen.');
  try { return await aboHolen(holen); } catch (e) {
    throw new Error(/Schlüssel/.test(e && e.message ? e.message : '') ? e.message : 'Das hat nicht geklappt. Ist das Handy online? Dann gleich noch einmal.');
  }
}

/** Alles aus: beim Server abmelden und das Abo aufgeben, soweit erreichbar. */
async function ganzAbmelden(z, holen) {
  try { if (z.kennung) await erinnernSchicken({ p_kennung: z.kennung, p_an: false }, holen); } catch { /* ohne Abo kommt ohnehin nichts an */ }
  try {
    const reg = await navigator.serviceWorker.ready;
    const abo = await reg.pushManager.getSubscription();
    if (abo) await abo.unsubscribe();
  } catch { /* kein Abo */ }
}

/** Einschalten – nur nach einem Tipp. Wirft mit einem Satz, wenn es nicht geht. */
export async function erinnernEin(zeiten, eintraege, tag, { ios = false, holen = (...a) => fetch(...a) } = {}) {
  const abo = await aboMitErlaubnis(ios, holen);
  const z = erinnernLesen();
  z.kennung = z.kennung || neueKennung();
  z.zeiten = Array.isArray(zeiten) && zeiten.length === 3 && zeiten.every((u) => UHR.test(u)) ? zeiten : z.zeiten;
  z.an = true;
  const erledigt = erinnernErledigt(eintraege, tag);
  try {
    await erinnernSchicken(anmeldung(z, abo, tag, erledigt), holen);
  } catch { throw new Error('Der Server ist gerade nicht erreichbar. Gleich noch einmal versuchen.'); }
  z.gemeldet = `${tag}|${erledigt.join(',')}|${z.zeiten.join(',')}`;
  erinnernSchreiben(z);
}

/**
 * Ausschalten (Mahlzeiten): sofort aus. Läuft „Alle X Tage“ weiter, bleibt
 * das Abo und die Anmeldung trägt nur noch sie; sonst beim Server abmelden
 * und das Abo aufgeben, soweit erreichbar.
 */
export async function erinnernAus({ holen = (...a) => fetch(...a) } = {}) {
  const z = erinnernLesen();
  erinnernSchreiben({ ...z, an: false, gemeldet: '' });
  if ((z.intervall && z.intervall.an) || rezeptAn(z)) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const abo = await reg.pushManager.getSubscription();
      if (abo) await erinnernSchicken(anmeldung({ ...z, an: false }, abo, '', []), holen);
    } catch { /* beim nächsten Einstellen */ }
    return;
  }
  await ganzAbmelden(z, holen);
}

/**
 * „Alle X Tage“ einschalten oder mit neuen Angaben anmelden – nur nach einem
 * Tipp. `angaben` { tage, uhr, text, start }; wirft mit einem Satz, wenn es
 * nicht geht.
 */
export async function erinnernIntervallEin(angaben, eintraege, tag, { ios = false, holen = (...a) => fetch(...a) } = {}) {
  const iv = intervallPruefen(angaben);
  if (!iv) throw new Error(`Bitte einen Abstand von ${INTERVALL_TAGE_MIN} bis ${INTERVALL_TAGE_MAX} Tagen, eine Uhrzeit und einen Tag wählen.`);
  const abo = await aboMitErlaubnis(ios, holen);
  const z = erinnernLesen();
  z.kennung = z.kennung || neueKennung();
  z.intervall = { ...iv, an: true };
  const erledigt = z.an ? erinnernErledigt(eintraege, tag) : [];
  try {
    await erinnernSchicken(anmeldung(z, abo, tag, erledigt), holen);
  } catch { throw new Error('Der Server ist gerade nicht erreichbar. Gleich noch einmal versuchen.'); }
  if (z.an) z.gemeldet = `${tag}|${erledigt.join(',')}|${z.zeiten.join(',')}`;
  erinnernSchreiben(z);
}

/**
 * „Alle X Tage“ ausschalten: sofort aus und beim Server heraus. Laufen die
 * Mahlzeiten weiter, meldet die App sie ohne „Alle X Tage“ neu an; sonst ganz
 * ab. Die Angaben bleiben hier für das nächste Einschalten stehen.
 */
export async function erinnernIntervallAus(eintraege, tag, { holen = (...a) => fetch(...a) } = {}) {
  const z = erinnernLesen();
  const ohne = { ...z, intervall: z.intervall ? { ...z.intervall, an: false } : null };
  erinnernSchreiben(ohne);
  if (!z.an && !rezeptAn(z)) {
    await ganzAbmelden(z, holen);
    return;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const abo = await reg.pushManager.getSubscription();
    if (abo) await erinnernSchicken(anmeldung(ohne, abo, tag, z.an ? erinnernErledigt(eintraege, tag) : []), holen);
  } catch { /* beim nächsten Einstellen */ }
}

/**
 * Die Erinnerung ans Rezept einschalten – nur nach einem Tipp. `rezeptTag`
 * ist der früheste fällige Tag (js/rezept.js, rezeptTag) oder null. Wirft
 * mit einem Satz, wenn es nicht geht.
 */
export async function erinnernRezeptEin(rezeptTag, eintraege, tag, { ios = false, holen = (...a) => fetch(...a) } = {}) {
  const abo = await aboMitErlaubnis(ios, holen);
  const z = erinnernLesen();
  z.kennung = z.kennung || neueKennung();
  z.rezept = { an: true, tag: ISO.test(String(rezeptTag || '')) ? rezeptTag : '' };
  const erledigt = z.an ? erinnernErledigt(eintraege, tag) : [];
  try {
    await erinnernSchicken(anmeldung(z, abo, tag, erledigt), holen);
  } catch { throw new Error('Der Server ist gerade nicht erreichbar. Gleich noch einmal versuchen.'); }
  if (z.an) z.gemeldet = `${tag}|${erledigt.join(',')}|${z.zeiten.join(',')}`;
  erinnernSchreiben(z);
}

/**
 * Die Erinnerung ans Rezept ausschalten: sofort aus. Läuft noch etwas
 * anderes, meldet die App neu an – ohne p_rezept_tag, also beim Server
 * ohne Datum; sonst ganz ab.
 */
export async function erinnernRezeptAus(eintraege, tag, { holen = (...a) => fetch(...a) } = {}) {
  const z = erinnernLesen();
  const ohne = { ...z, rezept: { an: false, tag: '' } };
  erinnernSchreiben(ohne);
  if (!z.an && !(z.intervall && z.intervall.an)) {
    await ganzAbmelden(z, holen);
    return;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const abo = await reg.pushManager.getSubscription();
    if (abo) await erinnernSchicken(anmeldung(ohne, abo, tag, z.an ? erinnernErledigt(eintraege, tag) : []), holen);
  } catch { /* beim nächsten Einstellen */ }
}

/**
 * Den fälligen Tag nachschicken, wenn er sich geändert hat – etwa nach
 * „＋ Neue Packung“ oder einem neu eingetragenen Vorrat. Nur, wenn die
 * Erinnerung ans Rezept an ist. Wirft nie.
 */
export async function erinnernRezeptStand(rezeptTag, eintraege, tag, { holen = (...a) => fetch(...a) } = {}) {
  const z = erinnernLesen();
  if (!rezeptAn(z) || !z.kennung) return false;
  const neu = ISO.test(String(rezeptTag || '')) ? rezeptTag : '';
  if (neu === z.rezept.tag) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const abo = await reg.pushManager.getSubscription();
    if (!abo) return false;
    const mit = { ...z, rezept: { an: true, tag: neu } };
    await erinnernSchicken(anmeldung(mit, abo, tag, z.an ? erinnernErledigt(eintraege, tag) : []), holen);
    erinnernSchreiben({ ...erinnernLesen(), rezept: mit.rezept });
    return true;
  } catch { return false; }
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
  await erinnernSchicken(anmeldung(z, abo, tag, erledigt), holen);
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
  if (!(z.an || (z.intervall && z.intervall.an) || rezeptAn(z)) || !z.kennung) return 'Erst einschalten.';
  try {
    const r = await mitFrist((signal) => holen(ERINNERN_FUNKTION, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ art: 'probe', kennung: z.kennung }), signal,
    }));
    if (r.ok) return 'Probe ist unterwegs.';
    if (r.status === 429) return 'Für heute genug Proben.';
    return 'Die Probe kam nicht durch. Einmal aus- und wieder einschalten.';
  } catch { return 'Kein Netz – später noch einmal.'; }
}
