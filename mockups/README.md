# TRIP · Reglab Search | Schermontwerpen

Open [index.html](index.html) rechtstreeks in een browser. Het bestand is zelfstandig, schaalbaar en werkt offline. Er is geen server nodig. De zes schermen en één extra foutdetail zijn opgeslagen als PNG op 1920 × 1080 pixels. Alle dossiergegevens zijn verzonnen.

| Scherm | Interactief | Afbeelding |
| --- | --- | --- |
| 1. Aanmelden | [Inloggen](index.html#login) | [PNG](01-inloggen.png) |
| 2. Zoeken en velden combineren | [Zoekscherm](index.html#zoeken) | [PNG](02-zoeken.png) |
| 3. Filteren en sorteren | [Zoekresultaten](index.html#resultaten) | [PNG](03-resultaten.png) |
| 4. Documenten selecteren en inzien | [Dossier met preview](index.html#preview) | [PNG](04-dossier-preview.png) |
| 5. Import voor beheerders | [Importcontrole](index.html#import) | [PNG](05-importeren.png) |
| 6. Audit voor beheerders | [Audittrail](index.html#audit) | [PNG](06-audittrail.png) |
| 7. Voorbeeld van een importfout | [Importeren](index.html#import) → Fouten → Fout bekijken | [PNG](07-importfout.png) |

## Probeer het zelf

1. Kies **Inloggen met Microsoft** voor de gebruikersweergave of **Als beheerder testen** voor alle schermen. Via het profiel rechtsboven kun je wisselen. Er wordt geen Microsoft-account benaderd.
2. Typ `Jans` of zoek op dossiernummer `00123`. De lijst verandert tijdens het typen. Combineer filters en wijzig de volgorde. Druk op `/` om de zoekbalk te activeren.
3. Open een treffer en klik op een documentnaam of oogje. Selecteer links bestanden terwijl je rechts bladert of inzoomt. Kies ook het organogram voor een voorbeeld van een afbeelding. Op smalle telefoons staat de preview onder de lijst.
4. Met **Terug naar resultaten** blijven zoektekst, filters en sortering staan. Met **Esc** sluit je eerst de preview en daarna het dossier.

## Import van 15.000 ZIP-bestanden

Kies **Als beheerder testen** en open **Importeren**. De simulatie begint met 9.600 verwerkte ZIP-bestanden, waarvan 9.597 geslaagd en 3 met fouten. Van de overige bestanden zijn er 3 in behandeling en staan er 5.397 in de wachtrij. De voortgang telt zowel geslaagde als mislukte taken. Eén ZIP is één taak, ook als het archief meer dan één document bevat.

- Met **Pauzeren** en **Hervatten** regel je de voortgang van de demonstratie. De aantallen en het verwerkingstempo zijn fictief.
- Klik op **Geslaagd**, **Bezig**, **In wachtrij** of **Fouten** om de tabel te filteren. Klik nogmaals om dat filter op te heffen. Zoek bijvoorbeeld op `09599`.
- Via **Details** zie je de stappen ZIP uitpakken, PDF uitlezen en dossier opslaan. Open **Fout bekijken** voor een ontbrekend hoofdrapport, meerdere kandidaatrapporten of een beschadigde ZIP.
- **Herstel simuleren** toont de uitkomst van een nieuwe poging met een gecorrigeerde ZIP. Herlaad het scherm om de demonstratie opnieuw te beginnen.

## Huisstijl en versie

De [TRIP-bestanden](../assets/huisstijl/) zijn ongewijzigd overgenomen. Het volledige logo staat op het inlogscherm. De navigatie gebruikt het SVG-woordmerk. Het schermontwerp gebruikt TRIP-blauw, zilvergrijs en zwart, met groen, oranje en lime voor accenten. De actieve mockup werkt zelfstandig en bevat de logo's ook ingesloten.

De [vorige versie](oud/index.html) staat met de oorspronkelijke screenshots en handleiding in [oud/](oud/). Deze map is niet nodig voor de werking van de nieuwe versie.

Het prototype verwerkt geen echte documenten en bewaart geen gegevens. Een download toont een bevestiging ter illustratie. De import en audittrail gebruiken alleen fictieve gegevens. Gebruik geen echte cliëntgegevens als zoektekst. De PDF-indeling en importvoorbeelden doen geen uitspraak over de werkelijke bronstructuur.
