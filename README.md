# TRIP · Reglab Search

Open **[Reglab Search lokaal](http://127.0.0.1:3210)**. Kies **Als beheerder testen → Importeren**. Gebruik uitsluitend zelfgemaakte fictieve gegevens. Een echte Reglab-export, een paspoort of een echt cliëntnummer hoort hier niet thuis. De ontwikkelrollen zijn vrij te kiezen en de testomgeving kan niet vaststellen of de inhoud fictief is.

## Lokale start op Windows

Gebruik Docker Desktop met de Linux-engine en Node.js 24 of hoger. Voer de npm-opdrachten in de projectmap uit. PostgreSQL, de CLI-taak, de documentdienst en Next.js draaien in Docker. De host gebruikt alleen de standaardbibliotheek van Node.js voor bediening en tests. De eerste build haalt images en npm-pakketten op.

| Opdracht | Doel |
| --- | --- |
| `npm run local:init` | Alleen op een nieuwe installatie. Maakt uitsluitend de twee vaste, nog niet bestaande testmappen naast deze repo aan. Weigert bestaande locaties. Op deze machine is dit al gebeurd. |
| `npm run local:start` | Controleert de opslag, bouwt het image, start PostgreSQL en initialiseert het schema. Start de tijdelijke controletaak, documentdienst en webapp. Herhaal na bronwijzigingen. |
| `npm run local:status` | Toont de eigen containers en hun status. |
| `npm run local:test` | Controleert de draaiende installatie met TypeScript, map- en rollentests en HTTP-verzoeken. Dit levert synthetische auditregels op. |
| `npm run local:restart` | Vervangt de containers met het laatst gebouwde image en gebruikt het bestaande databasevolume en de bestaande testsleutels. |
| `npm run local:stop` | Stopt de lokale stack zonder het databasevolume, de sleutelmap of de testbestanden te verwijderen. |

**Niet verplaatsen.** Laat de repository op `C:\Repos\ReglabSearch` staan. Het startprogramma leidt de toegestane zustermappen af van deze projectlocatie en geeft ze expliciet door aan Docker Compose. Bij afwijkende paden of markeringen stopt het. Gebruik de startopdrachten hierboven. Start Compose niet met zelfverzonnen paden.

- `C:\Repos\ReglabSearch-Testdata` bevat `invoer`, `ontvangst`, `werk`, `documenten` en `herstel`. Plaats hier geen echte ZIP's. De importdienst bewaart ontvangen ZIP’s onder willekeurige ID’s in ontvangst. Documenten staan versleuteld onder een interne versie-ID. De twee L1-controleobjecten blijven aanwezig.
- `C:\Repos\ReglabSearch-Testsleutels` bevat alleen lokale testsleutels en unieke databasewachtwoorden. Deze map niet delen, verplaatsen, synchroniseren of committen. De inhoud wordt per dienst gekoppeld.
- PostgreSQL staat op een apart persistent Docker-volume met een installatiegebonden naam. De database bevat fictieve dossiermetadata na publicatie, importgegevens, testsessies, technische testmarkeringen en lokale auditgebeurtenissen. De versleuteling van de onderliggende Docker-schijf is niet aangetoond.
- Bij een ontbrekend controleobject maakt de tijdelijke taak bij de volgende start het ontbrekende fictieve voorbeeld opnieuw aan. Zij overschrijft geen bestaande documenten. Verwijder bij een storing geen mappen of volumes. Controleer eerst of de installatie, sleutels en opslagmarkeringen bij elkaar horen.

## Eén of meerdere ZIP’s testen

1. Download bij **Importeren** een of beide voorbeelden. Bewaar ze buiten de projectmap. Houd de voorgestelde namen `RLM202600201.zip` en `RLM202600202.zip` aan. Een browser kan bij opnieuw downloaden automatisch ` (1)` toevoegen. Dat past niet bij het rapportnummer.
2. Selecteer één ZIP of meerdere tegelijk met Ctrl of Shift. Bevestig dat alles fictief is en kies **Uploaden en controleren**. De browser verstuurt de ZIP’s afzonderlijk onder één batchnummer. Blijf op het scherm tot de overdracht is voltooid. Na een onderbreking kun je de al ontvangen selectie laten controleren. Nog niet verstuurde bestanden moet je opnieuw selecteren.
3. Volg de proefcontrole. Je kunt filteren, pauzeren, hervatten en een fout opnieuw aanbieden. Een nieuwe inhoud vraagt om een nieuwe upload. Kies na controle **goedgekeurde ZIP’s publiceren**. De proefcontrole maakt niets vindbaar. Tijdens publicatie worden dossiers afzonderlijk beschikbaar. Herhaling geeft **Ongewijzigd**. Een gewijzigde bijlage kan een nieuwe versie opleveren. Afwijkende identiteit blijft ter controle.
4. Zoek op `Zéph`, `00201` of `RLM202600202`. Open de treffer en kies het oog naast een PDF of afbeelding. Vink links documenten aan en gebruik **Selectie als ZIP**, **Alles als ZIP** of de pijl bij één bestand. Alleen de beheerder kan importeren en de laatste 50 auditgebeurtenissen inzien. De lokale test registreert de rol, geen echte identiteit.
5. Maak voor een foutproef een kopie van een voorbeeld onder de naam `RLM99999999.zip`. De afwijking met het rapport moet in de lijst verschijnen. Het originele dossier blijft beschikbaar.

### Eigen fictieve ZIP

Gebruik één ZIP per dossier. De naam is `RLM` met cijfers en `.zip`. Zet één ongenummerde PDF met een tekstlaag en de verwachte rapportsecties direct in de ZIP. Het RLM in dat rapport moet exact passen. Bijlagen hebben een numeriek voorvoegsel met underscore, bijvoorbeeld `1_bijlage.pdf`. PDF, PNG, JPEG en DOCX zijn toegestaan. Het gegenereerde voorbeeld toont de ondersteunde indeling. Er is geen OCR, virusscanner of inhoudelijke DOCX-analyse. Alleen de gecontroleerde PDF-indeling is beproefd.

Maximaal 15.000 ZIP’s en 16 GB per batch, 32 MB per ZIP, 100 bestanden en 64 MB uitgepakt per dossier, compressieverhouding maximaal 100. Downloads en previews delen lokaal een proceslimiet van 60 aanvragen per minuut en drie gelijktijdige acties. De browsersessie duurt 30 minuten. Na verwerking kun je de batch opnieuw openen via het keuzemenu. De app toont de laatste 50 batches.

### Mapimport en tests

Voor een mapimport mag de tester zelf uitsluitend fictieve ZIP’s direct in `C:\Repos\ReglabSearch-Testdata\invoer` zetten. Voer `node tools/import.mjs --alleen-fictief` uit vanuit de repo. Deze opdracht weigert andere locaties en gebruikt dezelfde API als het scherm. Controleer en publiceer in de browser. De mapimport laat de oorspronkelijke bestanden staan.

De opdracht `node --test --test-concurrency=1 tests/l2.test.mjs tests/l34.test.mjs` tegen de draaiende installatie voegt blijvende fictieve dossiers en auditregels toe. De parserproeven draaien met `docker run --rm --network none reglab-local:l01 node --test tests/parser.test.mjs`. Zie het [testverslag](tests/L5.md) voor de schaalproef, de beperkingen en het herstel.

## Gegevensgrens

De agent, de ontwikkelaar en Docker draaien op dezelfde ontwikkelmachine. Een naburige map verhindert niet dat een bevoegd Windows-account of een Docker-beheerder bij de gegevens kan. Dit is geen goedgekeurde omgeving voor cliëntgegevens. Bewaar echte exports uitsluitend in een onafhankelijke omgeving buiten het bereik van ontwikkelaccounts en -hulpmiddelen. Ook database, browser, API en logboeken moeten daar afgeschermd zijn. De testknoppen mogen daar niet beschikbaar zijn.

De webcontainer heeft geen toegang tot het documentvolume of de private documentsleutel. De tijdelijke taak versleutelt controleobjecten met JWE, RSA-OAEP-256 en A256GCM. De documentdienst controleert sessie, publicatie en integriteit voor vrijgave. Externe sleutelopslag, echte gebruikersauthenticatie en beveiliging van een vertrouwelijke installatie volgen later. Het lokale auditlog beschermt bestaande regels via beperkte PostgreSQL-rechten. Technische beheerders kunnen die bescherming omzeilen.

Zie [de projectbrief](AGENTS.md), het [faseplan](docs/ontwikkelplan/AGENTS.md) en de [synthetische testgevallen](tests/ACCEPTATIE.md).
