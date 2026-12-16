# Acceptatiegevallen voor L0 en L1

Alleen voor de synthetische ontwikkelomgeving. Maak geen fixtures van echte exports. Controles met echte gegevens staan buiten deze opdracht.

| Geval | Verwachte uitkomst | Controle |
| --- | --- | --- |
| Geen testmarkering, map in de repo, gedeeld sleutelpad of andere gegevensroot | Start wordt geweigerd vóór verwerking | `tests/storage.test.mjs`, `tools/storage.mjs` |
| Een tijdelijke junction verwijst naar de fictieve herstelmap | Canonieke controle weigert de koppeling | `tests/storage.test.mjs` |
| Eerste start, daarna herstart | Twee alleen voor dit doel gemaakte JWE-objecten. De tweede start gebruikt ze opnieuw | `workers/importer.mjs` en `workers/documents.mjs` |
| Eén byte gewijzigd in een kopie in het geheugen | Integriteitscontrole faalt. Geen uitvoer van de inhoud | Zelftest van de documentdienst |
| Webcontainer | Geen invoer, documentvolume, Docker-socket, private documentsleutel of migratieaccount | `tests/runtime.test.mjs` |
| Verkeerde modus of ontbrekend testkenmerk | Testaanmelding is niet beschikbaar | `tests/runtime.test.mjs` en `lib/guard.mjs` |
| Direct verzoek zonder sessie, met andere herkomst of onbekende rol | Toegang wordt geweigerd | `tests/web.test.mjs` |
| Gebruiker vraagt audit of import op | HTTP 403, weigering geregistreerd | `tests/web.test.mjs` |
| Beheerder controleert import en audit | HTTP 200, upload uit, audit leesbaar. Na afmelding is hergebruik van de sessie geweigerd | `tests/web.test.mjs` |
| Auditrechten | Webaccount mag toegestane kolommen toevoegen. Leesaccount kan alleen lezen. Geen UPDATE, DELETE of TRUNCATE | `tests/runtime.test.mjs` |
| Vervang containers | Dezelfde database met eerdere auditregels, geen verloren controleobjecten | `npm run local:restart` gevolgd door controle van de audit en documentdienst |

## Volgende fase, nog niet uitgevoerd

Leg voor L2 de volgende invoer volledig fictief aan in de afgescheiden testomgeving. Dit zijn hypothesen op basis van het [geschoonde concept](../docs/importstructuur/AGENTS.md). De eigenaar heeft de vrijgave daarvan nog niet gemarkeerd.

- Maak een ZIP met precies één ongenummerde PDF met rapportsecties en overeenkomend RLM, plus een genummerde PDF, DOCX en PNG. Verwacht één dossier, drie bijlagen, een vindbare hoofdpartij en een wederpartij met eigen rol. Een proefrun publiceert niets.
- Varieer voorloopnullen in de vier nummers, accenten en labels die over een paginagrens lopen. Verwacht behoud van identiteit, originele schrijfwijze en correcte datum. Laat de DOCX een afwijkende naam bevatten. Alleen de PDF is bron.
- Geef de ZIP en het rapport verschillende RLM-nummers. Test ook twee kandidaten, geen kandidaat en een scan als enige PDF. Geen publicatie. Een losse onleesbare bijlage bij een geldig rapport is een afzonderlijk probleem.
- Herhaal een ZIP en wijzig daarna een bijlage. Verwacht ongewijzigd respectievelijk een nieuwe versie of handmatige controle, nooit een dubbele actieve treffer.
- Test beschadiging, dubbele paden, absolute paden, te grote bestanden en een onderbroken batch. Geen onveilige verwerking, geen onvolledig gepubliceerd dossier en per item één verklaarde uitkomst.
