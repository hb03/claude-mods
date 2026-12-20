---
name: plan
description: Mehrstufiges Vorhaben, das über mehrere Sitzungen läuft (mehrere Schritte, Geräte oder Tage, Neustart dazwischen), als Plan mit Schritten anlegen, fortführen und abhaken statt als einzelnen offenen Punkt. Verwenden beim Anlegen, Ändern oder Weiterführen eines Plans, bei Marken wie „schritt erledigt: P7.2“ und beim Suchen in alten Plänen, Punkten und Gedanken im Archiv.
---

# Pläne mit Schritten

## Plan oder Punkt

- **Punkt** (```` ```offen ````): eine Frage oder Aufgabe an den Nutzer, eine Entscheidung, eine Freigabe.
- **Plan** (```` ```plan ````): Arbeit für dich in mehreren Schritten über mehrere Sitzungen. Der Nutzer wird nur gefragt, wo ein Schritt auf ihn wartet („wartet #N“ mit einem normalen Punkt).
- Ein Vorhaben mit einem einzigen Schritt ist ein Punkt oder eine Aufgabe, kein Plan.

## Anlegen und ändern

Am Ende der Antwort, eigener Zaun:

````
```plan
# Lernender Kern
ziel: ein Satz, woran man das Ende erkennt
bezug: #884, #887
details: plan-lernender-kern.md
1. Stufe 1 bauen
2. Stufe 1 prüfen | nach 1
3. Ausrollen mumu1 | nach 2
4. Vorspielen einbauen | wartet #899
5. Ergebnis auswerten | ab 20.12. 18:00
```
````

- Kopf `# Titel` legt neu an, `# P7 Titel` ändert P7. Zeilen `ziel:`, `bezug:`, `details:` sind optional, dann je Schritt `N. Text`, dazu `| nach 1,2` (erst wenn die Vorgänger zu sind) `| wartet #Nr` (erst wenn der Punkt geschlossen ist) und `| ab 20.12. 18:00` (erst ab dieser Ortszeit; auch `ab 20.12.` = 0 Uhr oder `ab 18:00` = heute). Die Angaben lassen sich verbinden.
- `ab` startet nichts: Ist die Zeit da, nimmt die nächste Sitzung den Schritt mit der nächsten Nachricht des Nutzers auf. Soll er ohne Nutzer anlaufen, zusätzlich eine geplante Aufgabe anlegen.
- Ein Änderungsblock ersetzt nur offene Schritte oder hängt neue an; Erledigtes bleibt.
- Der Mod vergibt die Nummer und antwortet mit einer Zeile „Plan: …“.

## Gute Schritte

- Ein prüfbares Ergebnis je Schritt (ein Commit, ein Test, ein Gerätezustand), nicht „arbeiten an …“.
- Höchstens 12 Schritte (hart 20), je Schritt höchstens 120 Zeichen. Mehr Text gehört in die `details:`-Datei, sie wird nie eingespielt.
- Die Abnahme steht im Schritt selbst („… und Test grün“), nicht in einem Schritt am Ende.
- Reihenfolge mit `nach`, nicht mit Zahlen im Text.

## Marken (am Zeilenanfang, immer mit P-Nummer)

```
schritt begonnen: P7.2
schritt stand: P7.2 – 9 von 12 Tests grün
schritt erledigt: P7.2 – Commit 5af7980
schritt erledigt: P7.2 – geprüft: mumu1 spielt Level 10
schritt blockiert: P7.4 – #899
schritt blockiert: P7.5 – ab 20.12. 18:00
schritt entfällt: P7.4 – Grund
plan ruht: P7
plan abgebrochen: P7 – Grund
```

- „erledigt“ braucht einen Beleg: einen echten Commit (wird mit git geprüft) oder „geprüft: Text“. Ohne Beleg lehnt der Mod ab.
- Beginne einen Schritt, bevor du an ihm arbeitest; so sehen andere Sitzungen, dass er belegt ist. Einen Schritt bei einer lebenden fremden Sitzung nimmst du nicht auf.
- Jede Marke bekommt eine Zeile „Plan: …“ als Antwort, auch eine Ablehnung mit Grund.

## Commit-Zeile

Eine eigene Zeile in der Commit-Nachricht hakt den Schritt von selbst ab:

```
Plan: P7.2 erledigt
```

Mehrere: `Plan: P7.2, P7.3 erledigt`. Nennt eine Nachricht P7.2 nur beiläufig, trägt der Mod das Kürzel lediglich in den Stand ein.

## Ablage

- `offene-punkte/plaene/P<nr>-<kurzname>.md`, eine Datei je Plan; sie ist der Stand. Nicht von Hand ändern, sondern per Block und Marke. Der Nutzer korrigiert mit `/offen plan 7 schritt 3 erledigt|offen|entfällt`.
- Abgeschlossene und abgebrochene Pläne wandern nach `archiv/plaene/`, je eine Zeile in `archiv/index-JJJJ.md`.

## Im Archiv suchen

Archiv und Index werden nie eingespielt. Zum Nachschlagen eines alten Plans, Punkts oder Gedankens:

1. `grep` im Index: `grep -i "stichwort\|P7\|#874" offene-punkte/archiv/index-*.md`.
2. Die Zeile nennt die Datei (`plaene/P7-….md`, `antworten-JJJJ-MM-TT.md`). Nur den einen Abschnitt lesen (mit `grep -n` die Zeile finden, dann `sed -n` oder Read mit Bereich), nie eine Archivdatei ganz.
3. Punkte: Nach 30 Tagen liegt der Tag in der Monatsdatei `antworten-JJJJ-MM.md` unter „## JJJJ-MM-TT“; der Index nennt weiter den Tagesnamen.
