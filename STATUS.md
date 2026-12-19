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
