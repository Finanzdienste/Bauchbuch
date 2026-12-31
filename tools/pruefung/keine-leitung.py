#!/usr/bin/env python3
"""Prueft, was diese App verschickt - und vor allem, was nicht.

    python3 tools/pruefung/keine-leitung.py

DIE ZUSAGE HAT SICH EINMAL GEAENDERT, UND ZWAR NUR IN EINE RICHTUNG: enger.

    frueher   "Die App sendet nichts."
    jetzt     "Die App sendet nichts ausser den Ideen, die du selbst
               eintippst und selbst abschickst."

Der Grund war kein Sinneswandel, sondern eine Sackgasse: Der Reiter "Ideen"
nahm Verbesserungsvorschlaege entgegen, und niemand bekam sie je zu sehen. Wer
etwas eintrug, hatte es aufgeschrieben; angekommen war es nirgends.

WAS SICH NICHT GEAENDERT HAT, und der eigentliche Grund fuer das Ganze war:
**Gesundheitsdaten verlassen dieses Geraet nie.** Kein Eintrag, kein Tag,
keine Auswertung, kein Bericht, keine Kennung, keine Zaehlung von Aufrufen.

Diese Datei ist der schnelle Nachweis: Sie braucht keinen Browser, laeuft in
einer Sekunde und faellt auch dann auf, wenn die Browsertests gerade aus einem
anderen Grund rot sind. Die gruendlicheren stehen daneben:

    tests/test-still.mjs      schreibt jede Anfrage mit; erlaubt genau den
                              einen POST nach Tastendruck und haelt seinen
                              Rumpf gegen ein volles Tagebuch
    tests/test-schweigen.mjs  klickt die ganze App mit Tagebuchdaten durch
                              und verlangt: null Anfragen

Erlaubt bleibt fetch() auf eigene Dateien - der Service Worker lebt davon.

EINE AUSNAHME, UND NUR DIESE (Fassung 45): In js/teilen.js beginnt jede
Funktion, die etwas schickt, mit teilenAktiv() - ohne Zustimmung zum Teilen
geht nichts. Nur teilenAntworten() nicht: Sie schickt die Antwort auf eine
kurze Frage der Vertrauensperson, und gefragt wird gerade dann, wenn auf dem
Geraet nicht geteilt wird. Dafuer ist sie enger gefasst als jede andere, und
das prueft diese Datei Zeile fuer Zeile:

    - die Kopplung kommt allein aus ihrem ersten Argument `code`, geprueft von
      teilenKopplungPruefen; die Helfer dazwischen lesen und schreiben keinen
      Speicher, nichts wartet danach auf ein Ja, und geteilt wird nichts;
    - sie ruft genau einmal holen(), und zwar nur rpc/bodycheck_antworten;
    - ihr Rumpf hat genau sechs Felder: p_kopplung (kp.c), p_geraet
      (teilenGeraet()), p_frage, p_antwort, p_text, p_fassung - nichts sonst,
      auch nichts ausgebreitet.

Dass sie erst nach dem Knopfdruck laeuft und kein Wort aus dem Tagebuch
mitnimmt, pruefen tests/test-frage.mjs und tests/test-schweigen.mjs.

WAS HIER ABSICHTLICH NICHT GEPRUEFT WIRD: tools/

Unter tools/ steht seit dem Rueckkanal auch ein Werkzeug, das ins Netz greift
(tools/vorschlaege-holen.mjs, es holt die Vorschlaege aus dem Briefkasten).
Das ist kein Loch in dieser Pruefung, sondern liegt ausserhalb ihres
Gegenstands: Geprueft wird, was auf dem Geraet der Nutzerin laeuft. Nach dort geliefert
werden index.html, css/, js/, sw.js und die daraus erzeugte
dist/bauchbuch.html - und deren Inhalt bestimmt die feste Liste MODULES in
tools/build-single.py, nicht ein Suchmuster. Was unter tools/ liegt, laeuft auf
einem Rechner von GitHub und sieht kein Tagebuch; es kaeme selbst dann nicht
mit, wenn es wollte.

Wer das aendert - etwa indem tools/ irgendwann doch ausgeliefert wird -, muss
diese Liste hier erweitern. Deshalb steht der Grund dabei und nicht nur die
Auslassung.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent

DATEIEN = sorted(ROOT.glob('js/*.js')) + [ROOT / 'sw.js', ROOT / 'index.html']

# Die eine Datei, in der eine fremde Adresse stehen darf, und die einzige
# Adresse, die dort stehen darf. Kommt eine zweite dazu oder wandert diese
# woandershin, schlaegt die Pruefung an.
TUER = 'js/briefkasten.js'
ZIEL = 'https://briefkasten.tobias-kruse-184.workers.dev/idee'

# Die zweite Tuer (Fassung 31): Teilen mit einer Vertrauensperson. Sie hat
# keine feste Adresse - nur diese eine Vorlage, deren Projekt erst ein
# Kopplungslink liefert und die erst nach ausdruecklichem Ja benutzt wird.
TUER3 = 'js/erinnern.js'
ZIELE3 = ('https://vjyohppohmvhhxgwouti.supabase.co/functions/v1/bodycheck-erinnerung',
          'https://vjyohppohmvhhxgwouti.supabase.co/rest/v1/rpc/bodycheck_erinnerung_melden')
TUER2 = 'js/teilen.js'
ZIEL2 = 'https://${kp.r}.supabase.co/rest/v1/rpc/${fn}'

# Was in keiner Zeile stehen darf - auch nicht in der Tuer. Die Wege hier
# umgehen entweder jede Sichtbarkeit (sendBeacon feuert noch beim Schliessen
# des Tabs) oder halten eine Leitung offen, die niemand mehr sieht.
VERBOTEN = [
    (re.compile(r'\bXMLHttpRequest\b'), 'XMLHttpRequest'),
    (re.compile(r'navigator\.sendBeacon'), 'sendBeacon'),
    (re.compile(r'\bWebSocket\b'), 'WebSocket'),
    (re.compile(r'\bEventSource\b'), 'EventSource'),
    (re.compile(r'\bimportScripts\b'), 'importScripts'),
    (re.compile(r'<script[^>]+src="https?:'), 'ein Skript von auswaerts'),
    (re.compile(r'@import\s+url\('), 'ein CSS-Import'),
]

ADRESSE = re.compile(r'https?://[^\s"\'`)]+')

fehler = []

for datei in DATEIEN:
    rel = str(datei.relative_to(ROOT))
    text = datei.read_text(encoding='utf-8')
    for nr, zeile in enumerate(text.splitlines(), 1):
        for muster, was in VERBOTEN:
            if muster.search(zeile):
                fehler.append(f'{rel}:{nr}: {was} - {zeile.strip()[:90]}')

        for treffer in ADRESSE.findall(zeile):
            # In der Tuer ist genau eine Adresse erlaubt.
            if rel == TUER and treffer.rstrip("',;.") == ZIEL:
                continue
            if rel == TUER2 and treffer.rstrip("',;.`") == ZIEL2:
                continue
            if rel == TUER3 and treffer.rstrip("',;.`") in ZIELE3:
                continue
            fehler.append(f'{rel}:{nr}: eine Adresse - {treffer[:90]}')

# Die Tuer muss es geben, und die Adresse muss darin stehen. Ohne diese
# Pruefung faellt niemandem auf, wenn der Versand still verschwindet - und ein
# Reiter, der Ideen sammelt und nichts damit tut, ist genau der Zustand, aus
# dem das hier entstanden ist.
tuer = ROOT / TUER
if not tuer.exists():
    fehler.append(f'{TUER} fehlt - der Versand haette keinen Ort mehr')
else:
    quelle = tuer.read_text(encoding='utf-8')
    if ZIEL not in quelle:
        fehler.append(f'{TUER}: die Adresse des Briefkastens steht nicht mehr drin')
    # Die Tuer darf den Speicher nicht kennen. Solange sie store.js nicht
    # importiert und die Tagebuchfelder nicht anfasst, kann sie gar nicht an
    # ein Tagebuch herankommen - sie bekommt einen fertigen Text uebergeben
    # und sonst nichts.
    for verdaechtig in ('store.js', 'localStorage', 'eintraege'):
        for nr, zeile in enumerate(quelle.splitlines(), 1):
            nackt = zeile.strip()
            if nackt.startswith(('*', '//', '/*')):
                continue
            if re.search(rf'\b{re.escape(verdaechtig)}\b', zeile):
                fehler.append(
                    f'{TUER}:{nr}: fasst {verdaechtig} an - der Versand darf '
                    f'den Speicher nicht kennen, nur den uebergebenen Text'
                )

# Die eine Ausnahme von "zuerst teilenAktiv()" (Fassung 45, siehe oben):
# teilenAntworten() schickt die Antwort auf eine kurze Frage. Nur dieser Name,
# und nur, solange er die folgenden, engeren Regeln erfuellt.
AUSNAHME = 'teilenAntworten'
AUSNAHME_ZIEL = "teilenZiel(kp, 'bodycheck_antworten')"
AUSNAHME_FELDER = {'p_kopplung': 'kp.c', 'p_geraet': 'teilenGeraet()',
                   'p_frage': None, 'p_antwort': None, 'p_text': None, 'p_fassung': None}
# Die Kopplung kommt aus dem Code, ueber diese Helfer - und keiner davon darf
# den Speicher anfassen oder eine Kopplung woanders herholen.
AUSNAHME_HELFER = ('teilenCodeRoh', 'teilenLinkRoh', 'teilenAlsLink')
SPEICHER = re.compile(r'\b(localStorage|sessionStorage|indexedDB|teilenLies|teilenSchreib|'
                      r'teilenAktiv|teilenWartet|teilenWartetCode|TEILEN_\w+)\b')


def ohne_kommentare(text):
    """Quelltext ohne Block- und Zeilenkommentare (fuer diese Datei genuegt das)."""
    text = re.sub(r'/\*.*?\*/', '', text, flags=re.S)
    return '\n'.join(re.sub(r'(^|\s)//.*$', '', z) for z in text.splitlines())


def klammer_inhalt(text, start):
    """Was zwischen der Klammer bei text[start] und ihrem Gegenstueck steht."""
    paare = {'(': ')', '[': ']', '{': '}'}
    tiefe = []
    i = start
    zeichen = None
    while i < len(text):
        c = text[i]
        if zeichen:
            if c == '\\':
                i += 2
                continue
            if c == zeichen:
                zeichen = None
        elif c in '\'"`':
            zeichen = c
        elif c in paare:
            tiefe.append(paare[c])
        elif tiefe and c == tiefe[-1]:
            tiefe.pop()
            if not tiefe:
                return text[start + 1:i]
        i += 1
    return None


def oben_trennen(text):
    """Teilt an Kommas, die auf oberster Ebene stehen (nicht in Klammern oder Text)."""
    teile, tiefe, zeichen, anfang = [], 0, None, 0
    i = 0
    while i < len(text):
        c = text[i]
        if zeichen:
            if c == '\\':
                i += 2
                continue
            if c == zeichen:
                zeichen = None
        elif c in '\'"`':
            zeichen = c
        elif c in '([{':
            tiefe += 1
        elif c in ')]}':
            tiefe -= 1
        elif c == ',' and tiefe == 0:
            teile.append(text[anfang:i])
            anfang = i + 1
        i += 1
    teile.append(text[anfang:])
    return [t.strip() for t in teile if t.strip()]


def ausnahme_pruefen(quelle, rumpf, zeilen):
    """Die engeren Regeln fuer teilenAntworten(); Verstoesse landen in fehler."""
    wer = f'{TUER2}: {AUSNAHME}()'
    kopf = re.search(rf'export async function {AUSNAHME}\(([^,)]*)', quelle)
    if not kopf or kopf.group(1).strip() != 'code':
        fehler.append(f'{wer} nimmt die Kopplung nicht aus ihrem ersten Argument `code`')
    if not zeilen or zeilen[0] != 'const kp = teilenKopplungPruefen(teilenCodeRoh(code));':
        fehler.append(f'{wer} prueft nicht zuerst den uebergebenen Code mit teilenKopplungPruefen')
    elif not re.search(r'if \(!kp\) return', rumpf):
        fehler.append(f'{wer} bricht ohne gueltige Kopplung nicht ab')
    nackt = ohne_kommentare(rumpf)
    for nr, zeile in enumerate(nackt.splitlines(), 1):
        if SPEICHER.search(zeile):
            fehler.append(f'{wer}: fasst Speicher oder eine gemerkte Kopplung an - {zeile.strip()[:80]}')
    for helfer in AUSNAHME_HELFER:
        m = re.search(rf'\nfunction {helfer}\(.*?\n\}}', quelle, re.S)
        if not m:
            fehler.append(f'{TUER2}: {helfer}() fehlt - {AUSNAHME}() bekaeme die Kopplung nicht mehr nur aus dem Code')
        elif SPEICHER.search(ohne_kommentare(m.group(0))):
            fehler.append(f'{TUER2}: {helfer}() fasst Speicher an - {AUSNAHME}() darf die Kopplung nur aus dem Code nehmen')
    # Genau ein Versand, und nur an die eine Funktion.
    if len(re.findall(r'\bholen\b', nackt)) != 1 or f'await holen({AUSNAHME_ZIEL}, {{' not in nackt:
        fehler.append(f'{wer} darf holen() genau einmal rufen, und nur mit {AUSNAHME_ZIEL}')
    if re.findall(r'teilenZiel\([^)]*\)', nackt) != [AUSNAHME_ZIEL]:
        fehler.append(f'{wer} spricht eine andere Funktion an als bodycheck_antworten')
    if re.search(r'\b(vorschlagRufen|fetch)\b', nackt):
        fehler.append(f'{wer} schickt auf einem anderen Weg als holen()')
    # Der Rumpf: genau diese sechs Felder.
    stellen = [m.end() - 1 for m in re.finditer(r'JSON\.stringify\(', nackt)]
    if len(stellen) != 1:
        fehler.append(f'{wer} muss genau einen Rumpf bauen (JSON.stringify), hat {len(stellen)}')
        return
    inhalt = klammer_inhalt(nackt, stellen[0])
    objekt = (inhalt or '').strip()
    if not (objekt.startswith('{') and objekt.endswith('}')):
        fehler.append(f'{wer}: der Rumpf ist kein ausgeschriebenes Objekt')
        return
    felder = {}
    for eintrag in oben_trennen(objekt[1:-1]):
        if eintrag.startswith('...'):
            fehler.append(f'{wer}: der Rumpf breitet etwas aus ({eintrag[:40]}) - nur die sechs Felder')
            continue
        schluessel, _, wert = eintrag.partition(':')
        felder[schluessel.strip().strip('\'"')] = wert.strip() if _ else schluessel.strip()
    if set(felder) != set(AUSNAHME_FELDER):
        fehler.append(f'{wer}: der Rumpf hat {sorted(felder)}, erlaubt sind genau {sorted(AUSNAHME_FELDER)}')
    for feld, soll in AUSNAHME_FELDER.items():
        if soll is not None and feld in felder and felder[feld] != soll:
            fehler.append(f'{wer}: {feld} muss {soll} sein, ist {felder[feld][:40]}')


# Die zweite Tuer: kennt den Speicher nicht, hat genau die eine Vorlage, und
# jeder Versand haengt an aktiv() - der Kopplung, der jemand zugestimmt hat.
tuer2 = ROOT / TUER2
if not tuer2.exists():
    fehler.append(f'{TUER2} fehlt')
else:
    q2 = tuer2.read_text(encoding='utf-8')
    if q2.count(ZIEL2) != 1:
        fehler.append(f'{TUER2}: die Vorlage der Adresse muss genau einmal dastehen')
    for nr, zeile in enumerate(q2.splitlines(), 1):
        nackt = zeile.strip()
        if nackt.startswith(('*', '//', '/*')):
            continue
        for verdaechtig in ('store.js', 'eintraege'):
            if re.search(rf'\b{re.escape(verdaechtig)}\b', zeile):
                fehler.append(f'{TUER2}:{nr}: fasst {verdaechtig} an - das Teilen bekommt den fertigen Text')
    # Jede Funktion, die von dort etwas schicken kann, beginnt mit der Kopplung
    # und bricht ohne sie ab. Die Namen fest (eine, die verschwindet, faellt auf),
    # dazu jede weitere exportierte async-Funktion (Fassung 41: die Vorschlaege
    # fuer "Meine Mittel").
    ASYNC_FN = re.compile(r'export async function (\w+)\(.*?\n\}', re.S)
    gefunden = {}
    for m in ASYNC_FN.finditer(q2):
        teile = m.group(0).split('\n')
        kopf = next((i for i, z in enumerate(teile) if z.rstrip().endswith('{')), 0)
        gefunden[m.group(1)] = '\n'.join(teile[kopf + 1:-1])
    pflicht = ('teilenMelden', 'teilenBeenden', 'teilenVorschlagHolen', 'teilenVorschlagErledigt',
               'teilenErledigtNachholen', AUSNAHME)
    for fn in pflicht:
        if fn not in gefunden:
            fehler.append(f'{TUER2}: {fn}() fehlt')
    for fn, rumpf in gefunden.items():
        zeilen = [z.strip() for z in rumpf.splitlines() if z.strip() and not z.strip().startswith('//')]
        if fn == AUSNAHME:
            ausnahme_pruefen(q2, rumpf, zeilen)
        elif not zeilen or zeilen[0] != 'const kp = teilenAktiv();':
            fehler.append(f'{TUER2}: {fn}() fragt nicht zuerst teilenAktiv() - ohne Zustimmung darf nichts gehen')
        elif not re.search(r'if \(!kp\b[^)]*\) return', rumpf):
            fehler.append(f'{TUER2}: {fn}() bricht ohne Kopplung nicht ab')
    # holen(...) nur in diesen Funktionen und im Helfer, der kp uebergeben bekommt.
    for nr, zeile in enumerate(q2.splitlines(), 1):
        if re.search(r'\bfetch\(', zeile) and 'holen = (...a) => fetch(...a)' not in zeile:
            fehler.append(f'{TUER2}:{nr}: fetch() ausserhalb der Vorgabe fuer holen')

# Die dritte Tuer (Fassung 36): Erinnerungen. Kennt den Speicher nicht und
# schickt nur nach dem Einschalten (erinnernLesen().an) bzw. nach einem Tipp.
tuer3 = ROOT / TUER3
if not tuer3.exists():
    fehler.append(f'{TUER3} fehlt')
else:
    q3 = tuer3.read_text(encoding='utf-8')
    for nr, zeile in enumerate(q3.splitlines(), 1):
        nackt = zeile.strip()
        if nackt.startswith(('*', '//', '/*')):
            continue
        if re.search(r'\bstore\.js\b', zeile):
            fehler.append(f'{TUER3}:{nr}: fasst store.js an')
    m = re.search(r'export async function erinnernStand\(.*?\n\}', q3, re.S)
    if not m or 'if (!z.an' not in m.group(0):
        fehler.append(f'{TUER3}: erinnernStand() fragt nicht zuerst, ob eingeschaltet ist')

# Auch das Blatt: eingebundene Schriften waeren ein Aufruf bei jedem Start.
css = (ROOT / 'css' / 'styles.css').read_text(encoding='utf-8')
for muster, was in [(re.compile(r'https?://'), 'eine Adresse'),
                    (re.compile(r'@import'), 'ein CSS-Import'),
                    (re.compile(r'url\(\s*[\'"]?(?!data:)[a-z]+:'), 'eine externe Quelle')]:
    for nr, zeile in enumerate(css.splitlines(), 1):
        if muster.search(zeile):
            fehler.append(f'css/styles.css:{nr}: {was} - {zeile.strip()[:90]}')

if fehler:
    print('Die App haette einen Weg nach draussen, den sie nicht haben darf:')
    for f in fehler:
        print('  ' + f)
    sys.exit(1)

print(f'{len(DATEIEN) + 1} Dateien geprueft: Ideen nur in {TUER} an genau eine Adresse,')
print(f'Teilen nur in {TUER2} und nur nach Zustimmung; ohne sie nur {AUSNAHME}() mit sechs Feldern')
print('an bodycheck_antworten. Sonst keine fremde Adresse.')
