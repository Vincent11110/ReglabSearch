# TRIP · Reglab Search

De lokale basis voor L0 en L1 draait op **[http://127.0.0.1:3210](http://127.0.0.1:3210)**. Gebruik dit exacte adres. De eerste pagina kan bij een koude start enkele seconden compileren. Gebruik **alleen volledig fictieve gegevens**. Er is nog geen upload- of zoekfunctie. Het [klikmodel](mockups/index.html) toont ook schermen uit latere fasen.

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

- `C:\Repos\ReglabSearch-Testdata` bevat `invoer`, `ontvangst`, `werk`, `documenten` en `herstel`. Plaats hier geen echte ZIP's. De importtaak opent geen bronbestanden. Zij maakt alleen twee vaste fictieve controleobjecten onder `documenten`.
- `C:\Repos\ReglabSearch-Testsleutels` bevat alleen lokale testsleutels en unieke databasewachtwoorden. Deze map niet delen, verplaatsen, synchroniseren of committen. De inhoud wordt per dienst gekoppeld.
- PostgreSQL staat op een apart persistent Docker-volume met een installatiegebonden naam. De database bevat uitsluitend testsessies, technische testmarkeringen en lokale auditgebeurtenissen. De versleuteling van de onderliggende Docker-schijf is niet aangetoond.
- Bij een ontbrekend controleobject maakt de tijdelijke taak bij de volgende start het ontbrekende fictieve voorbeeld opnieuw aan. Zij overschrijft geen bestaande documenten. Verwijder bij een storing geen mappen of volumes. Controleer eerst of de installatie, sleutels en opslagmarkeringen bij elkaar horen.

## Wat kun je nu proberen?

1. Kies **Als gebruiker testen**. Controleer de lokale status. Je ziet alleen Dossiers. Meld je af via het pictogram rechtsboven.
2. Kies **Als beheerder testen**. Controleer de extra tabbladen. **Importeren** test de beheerrechten zonder echte invoer. **Audittrail** toont de recente gebeurtenissen en kan worden vernieuwd. Start en uitkomst hebben dezelfde correlatie-ID in de database.
3. Meld af en herstart met `npm run local:restart`. De auditgeschiedenis blijft beschikbaar. Testsessies vervallen na 30 minuten. Beide rollen zijn vrij te kiezen en werken uitsluitend als lokale testidentiteit.

## Gegevensgrens

De agent, de ontwikkelaar en Docker draaien op dezelfde ontwikkelmachine. Een naburige map verhindert niet dat een bevoegd Windows-account of een Docker-beheerder bij de gegevens kan. Dit is geen goedgekeurde omgeving voor cliëntgegevens. Bewaar echte exports uitsluitend in een onafhankelijke omgeving buiten het bereik van ontwikkelaccounts en -hulpmiddelen. Ook database, browser, API en logboeken moeten daar afgeschermd zijn. De testknoppen mogen daar niet beschikbaar zijn.

De webcontainer heeft geen toegang tot het documentvolume of de private documentsleutel. De tijdelijke taak versleutelt controleobjecten met JWE, RSA-OAEP-256 en A256GCM. De documentdienst controleert de integriteit en geeft alleen een technische gezondheidsstatus door. Externe sleutelopslag, echte gebruikersauthenticatie en beveiliging van een vertrouwelijke installatie volgen later. Het lokale auditlog beschermt bestaande regels via beperkte PostgreSQL-rechten. Technische beheerders kunnen die bescherming omzeilen.

Zie [de projectbrief](AGENTS.md), het [faseplan](docs/ontwikkelplan/AGENTS.md) en de [synthetische testgevallen](tests/ACCEPTATIE.md).
