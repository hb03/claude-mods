<p align="center">
  <img src="assets/hero.svg" alt="Claude fragt. Du klickst. Nichts geht unter. Beispiel: Eine Freigabe steht mit Antwortknöpfen über der Eingabe." width="100%">
</p>

<p align="center">
  <a href="#in-einer-minute-startklar"><b>Installieren</b></a> ·
  <a href="#so-nutzt-du-es"><b>Nutzen</b></a> ·
  <a href="#pläne-für-größere-vorhaben"><b>Pläne</b></a> ·
  <a href="#weitere-plugins"><b>Weitere Plugins</b></a> ·
  <a href="#häufige-fragen"><b>Häufige Fragen</b></a>
</p>

Claude Code arbeitet lange am Stück, und mittendrin steht eine Frage an dich. Drei Antworten später ist sie nach oben gescrollt, und in der nächsten Sitzung weiß keiner mehr davon.

**`offene-punkte` holt solche Fragen zurück.** Das Plugin sammelt, was Claude von dir braucht, zeigt es direkt über der Eingabe und nimmt Offenes in die nächste Sitzung mit.

## In einer Minute startklar

Gib diese beiden Zeilen nacheinander in Claude Code ein:

```text
/plugin marketplace add hb03/claude-mods
```

```text
/plugin install offene-punkte@eigene-plugins
```

Starte Claude Code danach neu. **Fertig, einrichten musst du nichts.** Arbeite einfach wie immer: Sobald Claude etwas von dir braucht, erscheint die Frage über der Eingabe.

## So nutzt du es

<p align="center">
  <img src="assets/ablauf.svg" alt="1. Claude braucht dich: Die Frage steht über der Eingabe. 2. Du klickst: Antwort wählen, selbst schreiben oder auf später legen. 3. Claude macht weiter und hakt Erledigtes ab." width="100%">
</p>

### Der einfachste Weg

**Lies die Frage, klick auf eine Antwort, fertig.** Claudes Empfehlung steht immer an erster Stelle. Passt keine Antwort, findest du unter „mehr …“ ein Feld für deine eigene und die Auswahl „Später“.

Sind mehrere Fragen offen, beantworte sie einfach hintereinander. Das Plugin sammelt deine Antworten und schickt sie zusammen an Claude.

### So holst du am meisten heraus

| Wann | Was du tust | Was es dir bringt |
|---|---|---|
| **Am Anfang** | Schreib deine erste Nachricht wie gewohnt. | Offenes aus der letzten Sitzung ist wieder da. |
| **Zwischendurch** | Beantworte, was über der Eingabe steht. Anderes legst du auf später. | Claude muss nicht auf dich warten, und du vergisst nichts. |
| **Wenn dir etwas einfällt** | `/offen neu Impressum prüfen` | Der Gedanke ist notiert, ohne Claude zu unterbrechen. |
| **Am Ende** | `/abschluss` | Claude hakt Erledigtes ab, räumt im Hintergrund auf und schreibt eine Übergabe. Danach siehst du, ob alles gesichert ist und du die Sitzung beenden kannst. |

### Vier Befehle reichen

| Eingabe | Wirkung |
|---|---|
| `/offen` | zeigt alles, was offen ist, mit einem Menü für den Rest |
| `/offen neu <Text>` | legt einen eigenen Punkt an |
| `/offen 2 erledigt` | hakt Punkt 2 ab |
| `/abschluss` | bereitet das Ende der Sitzung vor und sagt dir, ob alles gesichert ist |

Die Nummer steht jeweils beim Punkt. Alles Weitere findest du im Menü oben im Fenster von `/offen`; `/offen hilfe` listet alle Befehle.

<details>
<summary><b>Noch mehr, wenn du es brauchst</b></summary>
<br>

| Du willst … | Eingabe |
|---|---|
| ohne Maus antworten | `/offen 2 a` oder `/offen 2 Nimm lieber Blau` |
| einen Punkt verwerfen | `/offen 2 weg` |
| einen Punkt auf morgen legen | `/offen 2 später morgen` |
| eine Idee für irgendwann festhalten | `/offen gedanke Dunkles Design anbieten` |
| den Faden wiederfinden | `/offen zusammenfassung` |
| gleich frisch weiterarbeiten | `/offen übergabe` schreibt die Übergabe und leert den Verlauf. |
| ein großes Vorhaben verfolgen | Bitte Claude um einen [Plan mit Schritten](#pläne-für-größere-vorhaben). |
| in der Desktop-App alles im Blick haben | `/offen` öffnet das Fenster „Offene Punkte“ neben dem Gespräch. |

</details>

Alle Befehle, Optionen und technischen Einzelheiten stehen in der [Dokumentation von offene-punkte](plugins/offene-punkte/README.md).

## Pläne für größere Vorhaben

Ein Punkt ist eine Frage an dich. **Ein Plan ist Arbeit für Claude, die mehrere Schritte oder Sitzungen braucht**, zum Beispiel ein Umbau. Claude arbeitet ihn Schritt für Schritt ab, und in der nächsten Sitzung geht es dort weiter, wo du aufgehört hast.

### So läuft es

1. **Anlegen:** Schreib zum Beispiel „Leg einen Plan mit Schritten an: Shop auf die neue Kasse umstellen“. Claude teilt die Arbeit auf, der Plan bekommt eine Nummer wie `P7`.
2. **Abarbeiten:** Claude meldet, woran es arbeitet, und hakt Fertiges ab. Dafür muss es einen Beleg nennen: einen Commit oder was es geprüft hat.
3. **Nachsehen:** Im Fenster von `/offen` klappt „Schritte zeigen“ beim Plan die einzelnen Schritte auf: was fertig ist, was läuft und worauf etwas wartet.
4. **Weitermachen:** Neue Sitzungen kennen den Stand des Plans. Soll Claude gleich den nächsten Schritt nehmen, klick beim Plan auf „Weiterarbeiten“ oder gib `/offen plan 7 weiter` ein.
5. **Fertig:** Sind alle Schritte abgehakt, schließt sich der Plan und wandert ins Archiv.

`/offen plan 7` zeigt dir jederzeit, wo es steht:

```text
P7 Neue Kasse · aktiv · 1/5
Ziel: Bestellungen laufen über die neue Kasse
✓ P7.1 Datenbank erweitern (Commit 5af7980, 08.12.)
▶ P7.2 Formular umbauen (du seit 14:10) – Stand: Validierung fehlt noch
⏸ P7.3 Zahlungsanbieter anbinden (wartet auf #12)
○ P7.4 Alles testen (nach 2, 3)
○ P7.5 Umschalten (nach 4, ab 20.12.2026 18:00)
```

| Zeichen | Bedeutung |
|---|---|
| ○ | offen; dahinter steht, worauf der Schritt noch folgt oder ab wann er dran ist |
| ▶ | in Arbeit; „du“ meint diese Sitzung |
| ✓ | erledigt, mit Beleg |
| ⏸ | wartet auf deine Antwort zu einem offenen Punkt, hier #12 |
| ✗ | entfällt |
| ? | angefangen, aber die Sitzung von damals läuft nicht mehr; eine andere kann übernehmen |

Beantwortest du Punkt #12, ist Schritt 3 von selbst frei. Ein Schritt mit Uhrzeit startet nicht allein: Ist die Zeit da, nimmt Claude ihn mit deiner nächsten Nachricht auf.

### Pläne steuern

Möchtest du Schritte ändern oder ergänzen, sag es Claude einfach. Den Rest erledigst du direkt:

| Du willst … | Eingabe |
|---|---|
| alle Pläne sehen | `/offen plan` |
| einen Plan mit seinen Schritten sehen | `/offen plan 7` |
| den nächsten Schritt angehen lassen | `/offen plan 7 weiter` |
| einen Schritt selbst abhaken | `/offen plan 7 schritt 3 erledigt` |
| einen Schritt streichen oder wieder öffnen | `/offen plan 7 schritt 3 entfällt` oder `… offen` |
| pausieren und später fortsetzen | `/offen plan 7 ruht`, dann `/offen plan 7 aktiv` |
| ganz aufhören | `/offen plan 7 abbrechen` |

Den Fortschritt siehst du auch in der Statuszeile und in der Desktop-App als Balken.

## Gedanken, Übergabe und Abschluss

**Gedanken** sind Einfälle, die jetzt nicht dran sind. `/offen gedanke Dunkles Design anbieten` legt einen ab, ohne dass Claude darauf reagiert. `/offen gedanken` zeigt alle mit Nummer. Später entscheidest du, was daraus wird:

| Eingabe | Was passiert |
|---|---|
| `/offen gedanke 3 senden` | Claude setzt ihn um |
| `/offen gedanke 3 interview` | Claude klärt die Einzelheiten vorher mit dir |
| `/offen gedanke 3 punkt` | er wird ein offener Punkt |
| `/offen gedanke 3 weg` | er ist verworfen |

**Die Übergabe** ist ein Brief an die nächste Sitzung: Ziel, Stand, nächster Schritt, Entscheidungen und was nicht geklappt hat. Die nächste neue Unterhaltung im selben Projekt bekommt ihn automatisch. `/offen übergabe` schreibt ihn und leert danach den Verlauf, mit `/offen übergabe nur` bleibt der Verlauf stehen.

**Der Abschluss** mit `/abschluss` macht mehr: Claude bringt zuerst Pläne und Punkte auf den aktuellen Stand und beendet, was im Hintergrund nicht mehr gebraucht wird. Ist alles so weit, folgt die Übergabe. Danach steht über der Eingabe eines von drei Ergebnissen:

| Farbe | Bedeutung |
|---|---|
| Grün | Alles ist gesichert, du kannst die Sitzung beenden. |
| Gelb | Du kannst beenden, aber Änderungen liegen nur auf deinem Rechner, also nicht committet oder nicht gepusht. |
| Rot | Noch nicht beenden. Der Grund steht dabei, zum Beispiel ein laufender Agent. |

Bei Grün und Gelb kannst du auch gleich frisch weiterarbeiten: „Verlauf leeren (/clear)“ beginnt eine neue Unterhaltung, die die Übergabe mitbekommt.

## Weitere Plugins

Nimm nur, was dir hilft:

| Plugin | Was du davon hast |
|---|---|
| **`kontext-anzeige`** | Du erfährst rechtzeitig, wann `/compact` sinnvoll ist und wie viel von deinen Limits übrig ist. Details zeigt `/kontext`. Installiere es zusammen mit `offene-punkte`, das die Warnungen über der Eingabe anzeigt. |
| **`push-wache`** | Bevor Claude in ein öffentliches Repo pusht, werden die neuen Commits auf Passwörter, Schlüssel und fremde Mailadressen geprüft. Bei einem Fund entscheidest du. |
| **`commit-erinnerung`** | Sind die Tests grün und Änderungen noch nicht gesichert, wird Claude ans Committen erinnert. |
| **`haiku-helfer`** | Logs sichten, Dateien suchen und Zustände abfragen übernimmt das günstigere Modell Haiku. |
| **`hintergrund-befehle`** | Lange Installationen und Builds startet Claude im Hintergrund, statt dich warten zu lassen. |
| **`sitzungsname`** | Sitzungen heißen `Thema · Projekt`, so findest du sie schnell wieder. |

Installiert werden sie genauso, zum Beispiel:

```text
/plugin install push-wache@eigene-plugins
```

## Häufige Fragen

<details>
<summary><b>Wo liegen meine Daten?</b></summary>
<br>

Die Liste liegt als lesbare Datei auf deinem Rechner, in einem Git-Projekt im Ordner `offene-punkte/`. Das Plugin nimmt den Ordner lokal von Git aus, damit er nicht versehentlich im Commit landet. Zum Auswerten gehen Ausschnitte der Sitzung an Claude, über deinen normalen Zugang zu Claude Code.

</details>

<details>
<summary><b>Kostet das zusätzlich?</b></summary>
<br>

Das Plugin ist kostenlos. Es verbraucht aber etwas von deinem Claude-Kontingent: Claude bekommt die offene Liste mit, und das kleine Modell Haiku fasst nach, wenn eine Frage sonst verloren ginge. `/offen kosten` zeigt, wie viel das ist.

</details>

<details>
<summary><b>Die Fragen stören mich gerade. Was tun?</b></summary>
<br>

„Ausblenden“ neben der Frage schaltet sie für diese Sitzung aus, `/offen` holt sie zurück. Dauerhaft geht es mit der Option `fragenAnzeigen`; die Liste wird trotzdem weitergeführt.

</details>

<details>
<summary><b>Wie bleiben die Plugins aktuell?</b></summary>
<br>

Von Hand mit `/plugin marketplace update eigene-plugins`. Von selbst geht es mit diesem Eintrag in `~/.claude/settings.json`:

```json
"extraKnownMarketplaces": {
  "eigene-plugins": {
    "source": { "source": "github", "repo": "hb03/claude-mods" },
    "autoUpdate": true
  }
}
```

</details>

<details>
<summary><b>Wie werde ich ein Plugin wieder los?</b></summary>
<br>

```text
/plugin uninstall offene-punkte@eigene-plugins
```

Deine Listen im Ordner `offene-punkte/` bleiben dabei liegen. Brauchst du sie nicht mehr, lösche den Ordner.

</details>

<details>
<summary><b>Gibt es Einschränkungen?</b></summary>
<br>

Die Plugins sind deutschsprachig. Die meisten nutzen eine Schnittstelle von Claude Code, die noch als *early access* gilt und sich ändern kann. Halte deshalb Claude Code und die Plugins aktuell.

</details>

## Für Fortgeschrittene

<details>
<summary><b>Statuszeile mit Modell, Kontext, Limits und Kosten</b></summary>
<br>

`statusline.sh` zeigt unter der Eingabe Repo, Zweig, Modell, Kontextbalken, Limits, Kosten und geänderte Zeilen; mit `kontext-anzeige` kommen die Cache-Werte dazu. Gebraucht werden `jq` und `gawk`. Eintrag in `~/.claude/settings.json`:

```json
"statusLine": {
  "type": "command",
  "command": "~/.claude/plugins/marketplaces/eigene-plugins/statusline.sh",
  "refreshInterval": 30
}
```

Unter Windows mit Git-Bash:

```json
"command": "\"C:/Program Files/Git/bin/bash.exe\" C:/Users/<name>/.claude/plugins/marketplaces/eigene-plugins/statusline.sh"
```

</details>

<details>
<summary><b>Neue Plugins aus dieser Sammlung von selbst installieren</b></summary>
<br>

`plugins-abgleich.sh` installiert beim Start jedes Plugin der Sammlung, das du noch nicht hast. Was du deaktiviert hast, bleibt aus. Gebraucht wird `jq`.

```json
"hooks": {
  "SessionStart": [
    { "hooks": [ { "type": "command", "command": "bash ~/.claude/plugins/marketplaces/eigene-plugins/plugins-abgleich.sh", "timeout": 120 } ] }
  ]
}
```

</details>

<details>
<summary><b>Mitentwickeln</b></summary>
<br>

Arbeite in einer eigenen Kopie, nicht unter `~/.claude/plugins/marketplaces/`: Das Auto-Update verwirft dort lokale Änderungen.

```text
claude plugin test plugins/offene-punkte
claude plugin validate .
```

Für eine neue Fassung die Version in `plugins/<name>/.claude-plugin/plugin.json` und in `.claude-plugin/marketplace.json` erhöhen.

</details>

---

<p align="center">
  <b>Probier es in deiner nächsten Sitzung aus:</b> <a href="#in-einer-minute-startklar">zwei Zeilen, dann läuft es.</a><br>
  <sub>Freie Software unter der <a href="LICENSE">MIT-Lizenz</a> · Fehler gefunden oder eine Idee? <a href="https://github.com/hb03/claude-mods/issues">Schreib ein Issue.</a></sub>
</p>
