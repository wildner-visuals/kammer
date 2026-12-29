## 29.12.2026: Design-Runde (kammer-v10)
- Bestand zeigt oben einen Frische-Balken („x von n Produkten gut haltbar“) und „Alles frisch“ mit Haken, wenn nichts abläuft. Warum: Bisher fehlte jede Aussage, wenn alles in Ordnung ist.
- Eingetragenes fliegt zur Kammer, Verbrauchtes zum Verlauf, Häkchen im Knopf (`feinschliff.js`). Gebucht wird sofort, eine Sperre verhindert doppeltes Buchen.
- Gelbe Schrift dunkler und Warnzahl im Dunkelmodus lesbar. Warum: Kontrast lag unter 4,5.
- Geprüft am Mac in Handybreite mit erfundenem Bestand, Datenbank gesperrt. Nicht geprüft: iPhone, echter Abgleich, Bon-Foto.

## 24.12.2026: Produkt-IDs abgesichert
- IDs laufen durch `esc()`. Warum: Daten aus der Gruppe sind fremd (Fable-Check 1.4). Am Gerät nicht geprüft.

## 24.12.2026: Fehlerbehebung (kammer-v8)
- Milch wird nicht mehr auf Milchreis gebucht, Bonbon wird erkannt, Abzüge sind keine Ware, geöffnet gilt höchstens bis zum aufgedruckten Datum, „Rückgängig“ endet beim Gruppenwechsel, Fehlerseiten kommen nicht in den Offline-Speicher. Warum: falscher Bestand.
- Geprüft am Mac mit erfundenen Daten, nicht am iPhone.

## 22.12.2026 abends: Lebender Hintergrund
- Neu: `szene.js` (gemeinsamer Baustein aus `_gemeinsam`), Motiv: Vorratsgläser. Warum: Julius wollte alle Apps und Websites schöner, mit Animation im Hintergrund; jede soll ein eigenes, passendes Motiv haben.
- 30 Bilder pro Sekunde, Pause beim Scrollen und im Hintergrund, Standbild bei „Bewegung reduzieren“. Warum: Akku und Lesbarkeit.
- Geprüft am Mac (headless, hell und dunkel, erfundene Daten). Nicht geprüft: iPhone, Akkuverbrauch, angemeldete Ansicht mit echten Daten.

# Status: Kammer

## 19.12.2026, Version 1 (Service Worker kammer-v1)
- Gruppen 1, 2, 3 wählbar, jede mit eigener Speisekammer. Auswahl bleibt auf dem Gerät.
- Bestand aus Bewegungen (Einkauf, Rausnehmen, Geöffnet, Verbraucht, Korrektur, Rückgängig). Doppelte Erfassung auf zwei Geräten führt nicht zu Konflikten, weil jedes Ereignis nur einmal zählt.
- Kassenbon fotografieren: Texterkennung im Gerät (Tesseract, deutsch), Prüfliste „Willst du das alles eintragen?“, dann Eintragen. Getestet mit einem gerenderten Bon-Foto: Namen und Mengen stimmten.
- Ablaufdatum: Richtwert nach Produktart (Milch 10 Tage, Fleisch 2 Tage, Konserven 2 Jahre usw.), Datum vom Etikett per Foto lesbar. Auf dem Kassenbon steht kein Ablaufdatum, deshalb ist das eine Schätzung, die man ändern kann.
- Warnungen: Ampel je Produkt, Hinweis oben in der Bestandsliste, Hinweis beim Öffnen der App einmal am Tag (wenn erlaubt).
- Gemeinsamer Stand über Supabase (Tabelle `kammer_bestand`, Zeilen `gruppe-1` bis `gruppe-3`). Tabelle `kammer_bestand` steht im Projekt „Öffentlich“ (19.12.2026 angelegt, Schreiben und Lesen mit dem App-Schlüssel geprüft).
- Sicherung als Datei speichern und wieder einspielen.

## Nicht getestet
- Echtes iPhone und echte Kamera (nur Browser-Vorschau am Mac).
- Abgleich zwischen zwei Geräten im echten Betrieb (Tabelle ist da, aber noch kein zweites Gerät getestet).
- Ablauf-Erinnerung als Mitteilung kommt nur beim Öffnen der App. Ein geplanter Versand ohne Öffnen ist nicht eingebaut.

## Offen
- Icons sind von der Lager-App übernommen, eigenes Icon wäre besser.

## Version 2 (19.12.2026): drei Durchgänge
- **Optik:** neues Raster, Filter-Chips (Alle/Bald ab/Leer) statt Häkchen, Karten mit Status-Pille und Zähler, 2-spaltige Kacheln beim Rausnehmen, Bottom-Sheets, Verlauf nach Tagen. Warum: auf dem Handy war alles dicht und „läuft in 365 Tagen ab“ unsinnig.
- **Grafik:** Liniensymbole (Tabs, Kategorien, Verlauf), Logo, neues Kammer-Icon (Vorratsglas mit Haken), sanfte Einblend-Animation. Warum: eigene Erkennbarkeit, nicht mehr Lager-Icon.
- **Logik:** Abgleich mit Konflikterkennung (PATCH nur wenn Stand unverändert, bis 4 Wiederholungen), Rückgängig im Verlauf, Fotos werden vor der Erkennung verkleinert, Bon-Namen werden ähnlichen Produkten zugeordnet, zweizeilige Bon-Positionen. Warum: zwei Handys gleichzeitig konnten sich sonst überschreiben.
- **Getestet:** zwei getrennte Geräte (localhost/127.0.0.1) gleichzeitig gegen Testtabelle, beide sehen beide Einträge. Nicht getestet: echtes iPhone, echte Kamera.
- **Offen:** Push-Funktion `push-abo` (anderes Supabase-Projekt) kennt „Kammer“ nicht in ihrer App-Liste; Eintrag nötig, sonst 400 bei Push-Anmeldung.

## 21.12.2026 Feinschliff-Durchgang
- Knöpfe reagieren beim Antippen, sauberere Überschriften, sichtbarer Tastaturfokus; wo vorhanden: Support/Account scrollen mit statt zu verdecken, Anmelde-Tor in App-Farbe mit Symbol. Warum: Julius wollte alle Apps schöner und feiner. Geprüft: Mac (headless, erfundene Daten), nicht am iPhone.

## 22.12.2026, Prüfung und Feinheiten (SW v4)
- Behoben: Kassenbon verschluckte Zeilen mit „ust“ oder „tel“ im Namen (Hähnchenbrust, Nutella, Krustenbrot); Apfelsaft und Tomatenmark galten als frisches Obst/Gemüse (7 Tage), Eiernudeln als Eier; fremde oder kaputte Daten aus dem gemeinsamen Stand werden bereinigt.
- Neu: Schätzdatum erscheint schon beim Tippen, unter „Leer“ die Liste zum Nachkaufen teilen.
- Warum: tiefe Prüfung, Wunsch Julius.
- Offen: Gruppen 1–3 sind ohne Code für jeden mit der Adresse les- und schreibbar (Stand aus Version 1, braucht Datenbankänderung). Echtes iPhone und Kamera nicht getestet.

## 22.12.2026, Gruppenwechsel beim Abgleich (SW v5)
- Behoben: Wer während eines laufenden Abgleichs die Gruppe wechselte, konnte Daten der alten Gruppe in die neue mischen. Der alte Abgleich bricht jetzt ab und die neue Gruppe wird danach abgeglichen. Speicherformat unverändert.
- Warum: bei der tiefen Prüfung gesehen.
- Offen: schon vermischte Einträge (falls passiert) räumt die App nicht selbst auf.
