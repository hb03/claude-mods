# offene-punkte

Mod für Claude Code: führt, was in einer Sitzung noch offen ist – Entscheidungen, Freigaben und Aufgaben, die der Nutzer selbst erledigen muss –, fragt es über der Eingabe ab und gibt die Liste je Projekt in die nächste Sitzung mit.

## Wie es läuft

- **Claude trägt ein.** Braucht Claude etwas vom Nutzer, schreibt er einen Block ```` ```offen ```` ans Ende seiner Antwort (Titel, Art, Stufe, Frage, bis zu zwei Möglichkeiten, bei Aufgaben eine Anleitung). Der Mod liest den Block, vergibt eine Nummer je Projekt und stellt die Frage über der Eingabe – immer auch mit „Eigene Antwort …“, „Später“, „Erledigt“, „Nicht relevant“.
- **Haiku fasst nach.** Endet eine Antwort mit einer Frage oder Bitte, ohne dass Claude einen Block geschrieben hat, liest Haiku die Antwort mit einem kurzen, strengen Auftrag (`NACHFASSEN_AUFTRAG`) und legt nur an, was sonst verloren ginge.
- **Antworten gehen gesammelt.** Gewählte Antworten gehen als eine Nachricht an Claude, spätestens 30 s nach der letzten Wahl; ist keine Frage mehr offen, liegen sie in der leeren Eingabe und gehen nach 5 s von selbst (Enter sofort, Tippen hält an). Ein Punkt schließt sich erst, wenn die Antwort bei Claude ist.
- **Claude schließt selbst.** „erledigt: #3“, „überholt: #4 – Grund“ oder „erledigt: Titel“ in einer Antwort schließt den Punkt sofort; die offene Liste bekommt Claude still mit jeder Nachricht, sobald sie sich geändert hat, und nach jeder Compaction erneut.
- **Alterndes schließt sich.** Punkte, die Claude über viele Antworten nicht mehr erwähnt, und nicht aufgegriffene Angebote schließen sich ohne Frage; beim Start und dann stündlich gleicht Haiku Punkte, die seit sechs Stunden liegen, mit den Commits und Entscheidungen seither ab (einmal je Projekt, nicht je Sitzung).
- **Menü.** Oben im Pane von `/offen` stehen in vier Gruppen (Punkte, Pläne, Gedanken, Sitzung) Knöpfe für alles, was es sonst nur als Befehl gibt; das Ergebnis steht direkt darunter. „Übergabe schreiben“ leert von dort nie den Verlauf, „Liste leeren“ fragt nach. „Alle Fragen abklären“ lässt Claude selbst klären, was er nachsehen kann, und den Rest als Auswahl fragen; „Alle prüfen und abarbeiten“ gleicht jeden offenen Plan mit dem tatsächlichen Stand ab und arbeitet danach die freien Schritte ab (ruhende Pläne werden nur geprüft).
- **Überblick.** Alle zwanzig Antworten, nach jeder Compaction und bei `/offen zusammenfassung` schreibt Haiku einen Überblick der Sitzung fort (alter Überblick plus neue Nachrichten; nach drei Fortschreibungen einmal ganz neu).
- **Abschluss.** `/abschluss` bereitet das Ende der Sitzung vor. Claude hakt erledigte Planschritte ab, passt Pläne an oder legt für Restarbeit einen neuen an, schließt erledigte Punkte und beendet eigene Hintergrundagenten und -befehle, die niemand mehr braucht. Committet und gepusht wird nur, was schon freigegeben war. Danach sieht der Mod selbst nach (laufende Agenten, git, nicht gesendete Antworten), schreibt die Übergabe ohne `/clear` und zeigt über der Eingabe eins von drei Ergebnissen: grün „Alles gesichert“, gelb „kann beendet werden, aber nicht alles ist in git gesichert“, rot „noch nicht beenden“ mit Grund. Hintergrundbefehle sieht der Mod nicht, dafür gilt Claudes Schlusszeile (`sitzung bereit` oder `sitzung offen: Grund`); fehlt sie, bleibt es rot. Bei Grün und Gelb leert ein Knopf gleich den Verlauf (`/clear`); die neue Unterhaltung bekommt die Übergabe. Mit der nächsten Nachricht verschwindet das Ergebnis.
- **Übergabe.** `/offen übergabe` lässt das Hauptmodell aufschreiben, was die nächste Sitzung braucht, legt es in `uebergaben/` ab und führt `/clear` aus; die nächste neue Unterhaltung bekommt es mit der ersten Nachricht, sonst den Überblick der letzten Sitzung, sofern er höchstens 7 Tage alt ist (`ueberblickVom` in `offen.json`; ohne Datum gilt er als veraltet).
- **Pläne.** Ein Vorhaben mit mehreren Schritten über mehrere Sitzungen legt Claude als ```` ```plan ````-Block an (Skill `offene-punkte:plan`: wann Plan statt Punkt, Blockformat, Marken, gute Schritte). Je Plan eine Datei `plaene/P<nr>-<kurzname>.md`, die der Stand ist; Schritte sind offen, in Arbeit (mit Sitzung), erledigt (mit Beleg), blockiert (wartet auf einen Punkt), entfallen oder verwaist (die Sitzung lebt nicht mehr). Mit `| ab 20.12. 18:00` ist ein Schritt erst ab dieser Uhrzeit frei; danach nimmt ihn die nächste Sitzung auf, von selbst startet der Mod keine. Claude meldet mit Marken wie `schritt erledigt: P7.2 – Commit abc1234`; eine Commit-Zeile `Plan: P7.2 erledigt` hakt von selbst ab, der stündliche Haiku-Abgleich nur mit dem Vermerk „laut Abgleich“. Jede Nachricht trägt nur bei Änderung eine Zeile je Plan (höchstens drei), der Dauerhinweis ist eine Zeile und nur mit aktivem Plan. Sind alle Schritte zu, schließt sich der Plan, die Datei geht nach `archiv/plaene/` und eine Zeile in den Index; 14 Tage ohne Änderung ergeben einmal einen normalen Punkt.
- **Archiv.** `archiv/index-JJJJ.md` führt je Plan und je geschlossenem Punkt eine Zeile (`P7 · Titel · 08.12.–15.12. · erledigt · 4 Schritte · 5af7980 · plaene/P7-….md`, `#874 · Titel · 08.12. · entschieden: a · antworten-2026-12-08.md`). Archiv und Index werden nie eingespielt; Claude sucht per Grep im Index und liest nur den einen Abschnitt (Skill `plan`). Der Index nennt für Punkte den Tagesnamen; nach 30 Tagen steht der Tag in `antworten-JJJJ-MM.md` unter „## JJJJ-MM-TT“ – so bleibt der Index beim Aufräumen unberührt. Das Archiv wird nie automatisch gelöscht. Noch offen: ein Archiv für verarbeitete Gedanken (`archiv/gedanken-JJJJ.md`) – claude-web schreibt `gedanken.md` ebenfalls, das braucht eine Abstimmung.
- **Gedanken.** `/offen gedanke <Text>` notiert einen Einfall in `gedanken.md` (wie claude-web es führt); senden, ins Planungsinterview geben, als Punkt übernehmen, prüfen lassen. Claude vermerkt per „gedanke erledigt: G3 – Commit abc1234“.

## In der Claude-App (ab 0.21.0)

- **Erkennung.** Die App startet Sitzungen über das SDK und meldet `isInteractive: false`. Der Mod erkennt sie an `CLAUDE_CODE_ENTRYPOINT=claude-desktop` oder an einer angehängten Oberfläche (`session.attach`) und läuft dort wie im Terminal, samt Haiku. Getipptes kommt dort mit Herkunft `sdk`; Ereignisse der App (`<ci-monitor-event>`, `<side-sessions-event>`) zählen als Maschine.
- **Offene Punkte von selbst.** In der Desktop-App öffnet sich das Pane „Offene Punkte“, sobald etwas offen ist – einmal je Sitzung, geschlossen bleibt es zu (Option `widgetVonSelbst`). Der Mod bittet dabei um die kleine Form; zeigt die App sie, stehen dort nur die Zahl der offenen Punkte, der dringendste und bis zu zwei Planbalken. Bisher erschien im Test das große Pane.
- **Schritte zeigen.** Knopf bei jedem Plan im Pane: klappt die einzelnen Schritte mit Zustand, Beleg und Stand auf und wieder zu (wie `/offen plan 7`).
- **Weiterarbeiten.** Knopf bei jedem Plan im Pane: wie `/offen plan 7 weiter` in dieser Sitzung; nur wenn ein Schritt frei, verwaist oder hier begonnen ist.
- **Rechtsklick.** Auf markiertem Text im Gespräch: „Als offenen Punkt“ und „Als Gedanke“.
- **Mitteilungen** (Option `mitteilungen`). Ein neuer blockierter Punkt meldet sich nach einer Minute, wenn du bis dahin nicht zurück bist (unter Windows: wenn er dann noch offen ist und du in der Sitzung nichts getippt hast); ein zurückgelegter am Tag um 8 Uhr (höchstens sieben Tage voraus, weiter entfernte plant die nächste Sitzung ein). Erledigtes nimmt seine Mitteilung zurück. Unter Windows zeigt der Mod sie selbst über Windows PowerShell (Absender „Windows PowerShell“), weil die App Mitteilungen von Plugins noch nicht freigeschaltet hat; den Termin um 8 Uhr hält Windows, auch ohne laufende Sitzung. Wird die Sitzung innerhalb der Minute archiviert oder beendet, kommt keine.
- **Keine Doppelfragen.** Eine Frage allein in der letzten Zeile bekommt von der App schon Knöpfe: Claude schreibt dafür keinen Block, und Haiku fasst sie nicht nach. Sie steht damit nicht in `offen.md`.
- **Optik.** Pläne als Balken, die Empfehlung hervorgehoben, Knöpfe rechts. Terminal und Handy zeichnen wie bisher.

## Befehle

| Befehl | Wirkung |
|---|---|
| `/offen` | Liste mit Überblick und Menü; steht das Pane, nur eine Zeile |
| `/offen hilfe` | alle Befehle, nach Gruppen |
| `/offen 2 a` · `/offen 2 a c` | Antwort(en) wählen |
| `/offen 2 <Text>` · `/offen 2 antwort <Text>` | freie Antwort, geht sofort |
| `/offen 2 erledigt|weg|aktuell` · `/offen 2 3 erledigt` | schließen, verwerfen, zurückholen; mehrere auf einmal (die alten Kurzformen `/erledigt 2 3` und `/weg 2` gehen weiter, stehen aber nicht mehr in der Befehlsliste) |
| `/offen 2 später [sitzung|morgen|drei|woche]` | zurücklegen (ohne Zusatz: ans Ende) |
| `/offen alle weg|erledigt [Grund]` | alles auf einmal |
| `/offen klären [alle]` | Claude geht die offenen Punkte per Marke durch |
| `/offen fragen` | alle Fragen dieser Sitzung abklären, auch zurückgelegte: Claude klärt, was geht, und fragt den Rest als Auswahl |
| `/offen neu <Text>` | eigenen Punkt anlegen |
| `/offen überblick` | Überblick ganz neu schreiben |
| `/abschluss` · `/offen abschluss` | Ende der Sitzung vorbereiten: Claude gleicht Pläne und Punkte ab und räumt Agenten und Befehle im Hintergrund auf; danach prüft der Mod selbst, schreibt die Übergabe und zeigt, ob du beenden kannst |
| `/offen übergabe [nur]` · `/offen übergaben` · `/offen übergabe 2` | Übergabe schreiben (ohne `/clear` mit „nur“), Archiv, ältere zeigen |
| `/offen gedanke <Text>` · `/offen gedanken` · `/offen gedanke 3 senden|interview|punkt|erledigt|weg` · `/offen gedanken prüfen` | Gedanken |
| `/offen plan` · `/offen plan 7` | Pläne mit Fortschritt; die Schritte eines Plans |
| `/offen plan 7 weiter` | Claude bitten, den hier begonnenen Schritt fortzusetzen, sonst den nächsten freien (oder verwaisten) aufzunehmen |
| `/offen pläne abarbeiten` | alle offenen Pläne mit dem tatsächlichen Stand abgleichen und die freien Schritte abarbeiten |
| `/offen plan 7 ruht\|aktiv\|abbrechen [Grund]` | Zustand eines Plans ändern |
| `/offen plan 7 schritt 3 erledigt\|offen\|entfällt [Text]` | Korrektur von Hand, ohne Beleg-Pflicht (Beleg „von Hand“), auch an fremden oder verwaisten Schritten |
| `/offen archiv index` | einmalig und wiederholbar: Index aus vorhandenen `antworten-*.md` aufbauen, ohne Haiku |
| `/offen kosten [Tage]` | Haiku-Kosten je Art, Kontext fürs Hauptmodell, Nutzung je Befehl |
| `/offen senden` · `/offen leeren` | gesammelte Antworten jetzt senden; Liste leeren (fragt nach, `/offen leeren ja` leert sofort; aus `eingang.txt` ohne Rückfrage) |
| `/offene-punkte:offen-fragen` | Skill für die Handy-App (kein Pane): stellt die offenen Punkte als anklickbare Auswahl und führt die Antworten über `eingang.txt` aus |
| `/offen zusammenfassung` | (auch `/zusammenfassung`) die ganze Sitzung zusammenfassen (Fork des Hauptmodells) |

Eine selbst geschriebene Antwort „Zum offenen Punkt „Titel“: …“ schließt den Punkt mit der Nachricht.

## Dateien im Projektordner

Im Git-Repo `<projekt>/offene-punkte/` (in `.git/info/exclude` eingetragen), sonst `~/.claude/offene-punkte/<projektpfad>/`.

| Datei | Inhalt |
|---|---|
| `offen.md` | lesbare Liste mit Datenblock im HTML-Kommentar (für ältere Sitzungen) |
| `offen.json` | dieselben Daten als JSON – Schnittstelle für claude-web; Feld `geschlossen` führt Geschlossenes 14 Tage als Grabstein; optionales Feld `plaene` (nr, titel, zustand, fertig, gesamt, dran) zeigt aktive und ruhende Pläne – abgeleitet aus `plaene/`, nie zurückgelesen |
| `antworten-JJJJ-MM-TT.md` | Entscheidungen mit Gründen; älter als 30 Tage in `antworten-JJJJ-MM.md` |
| `uebergaben/` | Übergaben (`JJJJ-MM-TT-HHMM.md`, `index.md`, `wartet.txt`) |
| `gedanken.md` | Gedanken (`### G3 · 14.10.2026 09:12 · Vermerk`) |
| `plaene/P<nr>-<kurzname>.md` | je Plan eine Datei (`# P7 Titel \| aktiv`, Zeilen `ziel:`, `bezug:`, `details:`, dann `N [ ] Text`); die Datei ist der Stand |
| `archiv/` | `index-JJJJ.md` (eine Zeile je Plan und Punkt) und `plaene/` (abgeschlossene Pläne); nie eingespielt |
| `eingang.txt` | Befehle von außen, je Zeile ein `/offen`-Befehl ohne das „/offen“; alle 15 s gelesen, nur von einer Sitzung ausgeführt |
| `kosten.jsonl` | je Haiku-Aufruf eine Zeile mit Tokens; `art: "kontext"` schätzt, was Claude mitbekommt; `art: "nutzung"` zählt Befehle, Wahlen, Blöcke und Marken |
| `.sperre/` | Sperrordner beim Schreiben (siehe unten) |
| `.sitzungen/<id>` | Lebenszeichen der laufenden Sitzungen (jede Minute) |
| `abgleich.txt` | wann der stündliche Abgleich zuletzt lief und von wem |

## Mehrere Sitzungen in einem Projekt

- Jede Sitzung schreibt `offen.md`, `offen.json`, Tagesverlauf und `gedanken.md` unter einer **Sperre**: `mkdir offene-punkte/.sperre` gelingt genau einer; ist sie älter als 15 s, gilt sie als verwaist und wird aufgehoben; nach rund 3 s Warten wird ohne Sperre geschrieben. Wer die Sperre hält, hebt sie per `rmdir` wieder auf. claude-web beachtet dieselbe Sperre beim Schreiben von `gedanken.md`.
- **Grabsteine:** geschlossene Punkte stehen 14 Tage in `offen.json` (`geschlossen`), auch wenn sie aus der Liste gefallen sind. Eine Sitzung, die einen Punkt noch offen kennt, schreibt ihn nicht wieder auf.
- **Nachladen:** ändert eine andere Sitzung `offen.md`, kommt der Stand per Änderungszeit im Eingangstakt und vor jeder Nachricht herein.
- **Worktrees und Unterordner:** Eine Sitzung in einem git-Worktree oder in einem Unterordner des Repos nutzt den Ablageordner des Hauptrepos (`git rev-parse --git-common-dir`), damit alle Sitzungen eines Projekts dieselbe Liste und dieselben Pläne sehen; die Ausnahme in `.git/info/exclude` steht im Hauptrepo. Ohne git oder ohne Repo bleibt es beim Ordner unter `~/.claude/offene-punkte/`. Vorab gestartete Sitzungen der Desktop-App (`~/.claude/spares/spare-…`) legen nichts ab, bis sie im Projekt sind.
- **Planschritte:** Ein Schritt in Arbeit trägt die Sitzung; ohne Lebenszeichen (5 Minuten) gilt er als verwaist und kann von einer anderen Sitzung (oder von Hand) übernommen werden. Alles Schreiben an Plandateien läuft unter derselben Sperre mit Neu-Lesen. Sitzungen ohne Menschen (`claude -p`, `--bg`) schreiben ihr Lebenszeichen selbst und bekommen nur Pläne mit eigenem oder verwaistem Schritt.
- **Lebenszeichen:** beim Start übernimmt eine Sitzung nur Punkte von Sitzungen ohne frisches Zeichen (5 Minuten); Punkte laufender Sitzungen stehen in `/offen`, werden dort aber nicht gefragt.

## Optionen

| Option | Standard | Bedeutung |
|---|---|---|
| `modell` | `haiku` | Modell für Nachfassen, Abgleich und Überblick |
| `haikuBisProzent` | 85 | darüber (5-Stunden-Fenster) kein Haiku mehr |
| `fragenAnzeigen` | true | aus: nur Statuszeile und `/offen` |
| `mitteilungen` | true | Systemmeldungen in der Claude-App |
| `widgetVonSelbst` | true | Pane „Offene Punkte“ in der Desktop-App von selbst öffnen, sobald etwas offen ist |

Ohne Menschen davor (`claude -p`, SDK) bleibt der Mod still; Antworten auf Maschinen-Eingaben (Peer-Nachrichten, Zeitpläne, claude-webs Klärung) werden nicht ausgewertet.

## Aufbau

- `hooks/register.tsx` verdrahtet die Hooks; `zustand.ts` hält den geteilten Zustand (`z`) und die Marken der Auswahl.
- `plaene.ts` (Pläne: Lesen, Eingang, Einspielung, Verwaist, Commit-Zeilen, Archiv, `/offen plan`), `logik/plan.ts` und `logik/archiv.ts` (reine Funktionen für Plandatei, Marken, Anzeige und Index).
- `dateien.ts` (Sperre, Schreiben, Speichern, Nachladen, Lebenszeichen), `haiku.ts` (Nachfassen, Abgleich, Überblick), `antworten.ts` (Wahl, Sammeln, Senden), `kommandos.ts` (`/offen`, Block, Gedanken, Übergabe, `eingang.txt`), `oberflaeche.tsx` (Bausteine für Band und Pane), `menue.tsx` (Menü im Pane), `app.ts` und `desktop.tsx` (Claude-App: Erkennung, Mitteilungen, Widget, Planbalken; reine Funktionen in `logik/app.ts`).
- `hooks/logik.ts` ist die Sammeldatei der reinen Funktionen aus `hooks/logik/` – und hält `AUFTRAG` wörtlich, weil claude-webs `remote_punkte.py` sie als Text liest.
- Zwei Regeln des Laders: `$` wandert über Dateigrenzen nur in Funktionsdeklarationen (`function f($)`), und `read`/`update` nehmen nur Zustandsreferenzen (`atom(...)`), die in derselben Datei stehen.
- `claude plugin test plugins/offene-punkte` führt die Tests aus, `claude plugin validate plugins/offene-punkte` prüft den Mod. Entwickelt wird in einer eigenen Arbeitskopie, nicht im Marketplace-Ordner unter `~/.claude/plugins/marketplaces/` – den klont das Auto-Update neu und verwirft lokale Commits.
