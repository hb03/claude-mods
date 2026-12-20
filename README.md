<p align="center">
  <img src="assets/hero.svg" alt="Claude fragt. Du klickst. Nichts geht unter. Beispiel: Eine Freigabe steht mit Antwortknöpfen über der Eingabe." width="100%">
</p>

<p align="center">
  <a href="#in-einer-minute-startklar"><b>Installieren</b></a> ·
  <a href="#so-nutzt-du-es"><b>Nutzen</b></a> ·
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
| **Am Ende** | `/offen übergabe` | Claude schreibt auf, was die nächste Sitzung wissen muss, und leert den Verlauf. Du startest frisch weiter. |

### Vier Befehle reichen

| Eingabe | Wirkung |
|---|---|
| `/offen` | zeigt alles, was offen ist |
| `/offen neu <Text>` | legt einen eigenen Punkt an |
| `/erledigt 2` | hakt Punkt 2 ab |
| `/offen übergabe` | schließt die Sitzung sauber ab |

Die Nummer steht jeweils beim Punkt.

<details>
<summary><b>Noch mehr, wenn du es brauchst</b></summary>
<br>

| Du willst … | Eingabe |
|---|---|
| ohne Maus antworten | `/offen 2 a` oder `/offen 2 Nimm lieber Blau` |
| einen Punkt verwerfen | `/weg 2` |
| einen Punkt auf morgen legen | `/offen 2 später morgen` |
| eine Idee für irgendwann festhalten | `/offen gedanke Dunkles Design anbieten` |
| den Faden wiederfinden | `/zusammenfassung` |
| ein großes Vorhaben verfolgen | Bitte Claude um einen Plan mit Schritten, `/offen plan` zeigt den Fortschritt. |
| in der Desktop-App alles im Blick haben | `/offen widget` öffnet eine kleine Karte. |

</details>

Alle Befehle, Optionen und technischen Einzelheiten stehen in der [Dokumentation von offene-punkte](plugins/offene-punkte/README.md).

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
