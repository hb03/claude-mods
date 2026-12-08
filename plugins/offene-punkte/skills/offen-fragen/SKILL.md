---
name: offen-fragen
description: Offene Punkte des Projekts als anklickbare Auswahl stellen – für die Handy-App und andere Oberflächen ohne das Pane von /offen. Verwenden, wenn der Nutzer "offen", "offene Punkte" oder "was ist offen" auf dem Handy sagt oder /offen-fragen tippt.
---

# Offene Punkte als Auswahl

Ziel: Der Nutzer beantwortet die offenen Punkte per Antippen. Das Pane von `/offen` gibt es nur im Terminal und am Desktop.

1. **Liste lesen.** `offen.json` im Ablageordner des Projekts: `<projekt>/offene-punkte/` im Git-Repo, sonst `~/.claude/offene-punkte/<projektpfad>/`. Das geht mit einem Aufruf, z. B. `jq -c '.punkte[] | select(.status=="offen" and (.ruht|not) and (.ausstehend|not)) | {nr,titel,frage,info,art,stufe,anleitung,optionen}' offen.json`.
2. **Pläne mitzeigen.** Steht in `offen.json` das Feld `plaene` (nur aktive und ruhende Pläne), vor den Fragen eine kurze Textzeile je Plan, z. B. „P7 Lernender Kern 1/4 · dran: P7.2 Stufe 1 prüfen“ (`titel`, `fertig`/`gesamt`, `dran`). Keine Frage daraus machen; ein Plan ist Arbeit für Claude. Der Nutzer korrigiert einen Plan per `eingang.txt`-Zeile wie `plan 7 schritt 3 erledigt`.
3. **Nichts offen?** Einen Satz sagen (die Plan-Zeilen bleiben), fertig.
4. **Fragen stellen** mit AskUserQuestion, höchstens 4 je Runde, dringendste (`stufe: blockiert`) zuerst. Je Punkt eine Frage:
   - `question`: Titel, Nummer und Frage aus `frage` in einem Satz, Nummer als „#<nr>“. Bei `art: aufgabe` zusätzlich, was der Nutzer selbst tun muss (kurz aus `anleitung`).
   - `header`: Titel (höchstens 12 Zeichen).
   - `options`: die `optionen` des Punkts, Text aus `label`. Endet ein Label auf „:“, trotzdem als Option anbieten; der Nutzer ergänzt über „Other“ eigenen Text. Gibt es keine Optionen, bei Aufgaben „Erledigt“ und „Später“, bei Entscheidungen „Später“ und „Nicht relevant“.
   - Mehr als 4 offen: nach der Runde fragen, ob die nächsten kommen, nicht von selbst weitermachen.
5. **Antworten ausführen.** Jede Antwort wie `/offen`-Befehl, aber ohne das Wort „offen“, als eigene Zeile an `eingang.txt` im Ablageordner anhängen (`>>`); die laufende Sitzung führt sie binnen 15 s aus:
   - Option gewählt: `<nr> a` bzw. `<nr> b` (Reihenfolge wie in `optionen`)
   - eigener Text: `<nr> antwort <Text>`
   - Erledigt: `<nr> erledigt` · Später: `<nr> später` · Nicht relevant: `<nr> weg`
   Eine Zeile je Punkt, Text einzeilig.
6. **Zum Schluss** in einem Satz sagen, was eingetragen wurde. Wenn eine Antwort Arbeit von dir verlangt (z. B. „Ja, einhängen“), diese gleich erledigen und den Punkt mit „erledigt: #<nr>“ schließen.

Nicht erfinden: Gibt es `offen.json` nicht, sagen, dass hier keine Liste existiert.
