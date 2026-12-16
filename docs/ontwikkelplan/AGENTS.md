# Reglab Search | Ontwikkelplan voor de lokale proef

**Stand van zaken** — lokale testversie tot en met L5 voor synthetische gegevens. De batchimport en dossierweergave zijn beschikbaar. Zie het [testverslag](../../tests/L5.md) voor de gemeten prestaties, herstelproef en open acceptatiepunten. Tijdens import is het zoekdoel nog niet gehaald. Zie de [startgids](../../README.md) en [acceptatiegevallen](../../tests/ACCEPTATIE.md). Het [klikmodel](../../mockups/index.html) toont ook toekomstige schermen. Mistrals [geschoonde importconcept](../importstructuur/AGENTS.md) blijft een concept. Lees eerst de [projectbrief](../../AGENTS.md). Dit plan verleent geen toegang tot bronmateriaal. De versleuteling van de Docker-schijf en de isolatie voor echte dossiers zijn niet aangetoond.

**Doel van de lokale oplevering** — op een ontwikkelmachine met Docker kan een tester fictieve ZIP's importeren, een partij vinden, de documenten van het juiste dossier openen, een selectie downloaden en de handelingen controleren. Dit werkt zonder Azure, Microsoft-account, externe OCR, modeldiensten of een echte export. Houd lokale ontwikkeling en een eventuele besloten proef met echte dossiers strikt gescheiden.

## L0 | Leg de opslaggrens en de testgevallen vast

**Eerst de opslaggrens, daarna de uploadfunctie.** Voorbeeld op de ontwikkelmachine, uitsluitend voor verzonnen gegevens. De map met testdata staat één niveau hoger naast de repo. Maak de mappen pas bij de bouw aan.

```text
C:\Repos\
├── ReglabSearch\                    project, ontwerp en broncode
└── ReglabSearch-Testdata\           apart opslaggebied voor fictieve tests
    ├── invoer\                      vooraf klaargezette synthetische ZIP's
    ├── ontvangst\                   uploads in quarantaine, per batch-ID
    ├── werk\                        begrensde tijdelijke verwerking
    ├── documenten\                  versleutelde objecten per interne dossier-ID
    └── herstel\                     test met versleutelde back-up
```

- **Locatie.** Stel de gegevensroot buiten de repository expliciet in via de uitvoeromgeving. Controleer vóór starten én vóór schrijven de werkelijke hostpaden en containerkoppelingen. Weiger een ontbrekende locatie, een map binnen de repo, de repo zelf, een voorouder van de repo, overlappende mappen, relatieve omwegen en links of junctions die grenzen doorbreken. Koppel nooit heel `C:\Repos` of een gebruikersprofiel aan een container. Koppel per container alleen de benodigde submappen.
- **Verwerking.** Schrijf uploads direct en begrensd naar versleutelde ontvangst. Controleer ook buffering door browser, proxy, framework en PDF-hulpprogramma's. Geen leesbare tijdelijke kopieën, dumpbestanden, bronnamen of paden in logs, cache, image, buildcontext, testsnapshots of projectmap. Gebruik interne ID's. Bewaar originele namen beschermd. Reinig werkruimte bij succes, fout, afbreken en herstart. Een Git-uitsluiting is hooguit een extra vangnet.
- **Minimale toegang.** De uploadroute schrijft uitsluitend naar ontvangst. Gebruik een apart testprofiel met toegang tot alleen de fictieve invoer. Een bestandskiezer kan zelf niet vaststellen of een bestand persoonsgegevens bevat. De importcontainer krijgt vooraf geplaatste invoer alleen-lezen en uitsluitend de noodzakelijke rechten op ontvangst, werkruimte en documentopslag. De documentdienst leest versleutelde objecten. De zoekfunctie heeft geen documentvolume of uitpaksleutel nodig. Geef applicatiecontainers geen Docker-socket. Houd PostgreSQL op een apart persistent versleuteld volume buiten Git. Bewaar lokale testsleutels afzonderlijk buiten de repo, documenten en back-up.
- **Echte gegevens.** De voorbeeldmap is alleen voor synthetische tests. Een map naast de repo kan nog steeds leesbaar zijn voor hetzelfde Windows-account. Gebruik voor echte gegevens uitsluitend een apart afgeschermde lokale testmachine of VM met eigen gebruikers, Docker-engine, opslag en sleutels, waar het agentaccount ook geen host-, beheer- of hypervisortoegang heeft. Kies daar desgewenst dezelfde indeling naast de projectmap. Geen gedeelde schijven, klembord, synchronisatie, browserprofielen, netwerktoegang vanuit de ontwikkelomgeving of hergebruik van de lokale testdatabase. Hanteer toegangsrechten waarmee alleen aangewezen personen en diensten de benodigde mappen bereiken.
- **Controle met lege omgeving.** Een bevoegde beheerder test vooraf met een fictief herkenningsbestand of de runtime de juiste map bereikt, terwijl de ontwikkelidentiteit de vertrouwelijke testmap niet kan opsommen en het bestand niet kan openen. Controleer ook alternatieve routes via Docker, database, lokale webinterface, logs, gedeelde mappen, downloads en back-ups. Laat alleen een geschoonde uitslag terugkomen. Codex onderzoekt zelf geen vertrouwelijke omgeving. Bij gedeelde bevoegdheden of onbewezen isolatie blijven echte documenten buiten de proef.

**Bronafspraken.** Mistrals concept beschrijft een beperkte steekproef van drie ZIP's. Het vakje in §7 is nog open. Behandel onderstaande regels als testhypothesen totdat de eigenaar de beschrijving vrijgeeft. Maak synthetische tegenvoorbeelden. Inventariseer vóór echte inzet nog de maximale omvang per ZIP, uitgepakte omvang, aantallen bestanden en totale batchgrootte, de bronperiode en het opruimbeleid. Test lokaal met instelbare limieten.

**Gereed wanneer** de paden voor fictieve tests zijn afgebakend, een foute configuratie veilig stopt en de synthetische acceptatiegevallen met verwachte uitkomsten zijn beschreven. De afzonderlijke toegangsproef voor echte gegevens mag later plaatsvinden en blokkeert geen synthetische ontwikkeling.

## L1 | Start de lokale basis

- Gebruik Docker Compose met Next.js/TypeScript en shadcn/ui, PostgreSQL met pg_trgm, een documentdienst en een tijdelijke importcontainer. Maak alleen de lokale webinterface bereikbaar via loopback. Geen externe diensten, openbare databasepoort of automatisch cloudgebruik. Leg voor de tester starten, stoppen, hervatten en veilig opnieuw vullen met fictieve data vast.
- Gebruik een lokale testsessie voor Gebruiker en Beheerder. Beide mogen alle gepubliceerde testdossiers zoeken, inzien en downloaden. Alleen Beheerder mag importeren en audit lezen. Controleer iedere route op de server. Laat de testlogin uitsluitend werken in expliciete lokale testmodus met synthetische opslag. Geen testlogin bij onbekende configuratie.
- Modelleer batch, ZIP-taak, dossier en versie, partij met rol, document en één lokale tabel `audit_log`. De applicatie voegt auditregels toe. De beheerweergave krijgt alleen leesrechten. Leg aanmelding, weigering, import, zoeken zonder zoektekst, openen, preview, download en auditinzage vast. Registreer start en uitkomst apart. Geef bij mislukte startregistratie geen gevoelige gegevens vrij.
- Toets lokale versleuteling met een aparte sleutel per bestand, beschermd met een lokale testsleutel. Test dat de zoekdienst geen bestanden ontsleutelt. Bewaar alleen noodzakelijke zoekvelden. Bewijs dat herstart en vervanging van containers geen gegevens verliezen.

**Gereed wanneer** beide rollen lokaal werken, een gewone gebruiker ook via een direct verzoek geen beheeractie kan uitvoeren, de testlogin buiten testmodus faalt en de opslaggrens uit L0 aantoonbaar blijft gelden.

## L2 | Bewijs de hele keten met één fictief dossier

1. Bied één zelfgemaakt ZIP-bestand aan. Doe eerst een proefrun zonder publicatie. Controleer paden, dubbele bestandsnamen, omvang, aantallen, compressieverhouding, bestandstype, integriteit en scanuitkomst. Isoleer PDF- en ZIP-verwerking. Weiger onveilige of niet-ondersteunde archieven.
2. Test één ZIP per dossier. Zoek één ongenummerde PDF met de verwachte secties Dossierinformatie, Beoordeling en Audit trail. Een genormaliseerde projectnaam is alleen een aanwijzing. Eis exacte overeenkomst van de RLM-identificatie in ZIP-naam en dossierblok. Gebruik secties voor herkenning zonder de beoordeling te publiceren. Bij nul of meerdere kandidaten of een afwijkend nummer blijft het dossier buiten de zoekresultaten.
3. Lees de zichtbare tekstlaag op basis van labels en posities, ook over paginagrenzen. Bewaar RLM, het dossiernummer van het kantoor (Adderant), RLC en het afzonderlijke cliëntnummer als vier tekstvelden met behoud van voorloopnullen. Scheid dossier- en partijblokken. Neem projectnaam, hoofdcliënt, extra partijen en hun rollen op. Vul ontbrekende waarden niet zelf in.
4. Gebruik ‘Dossier aangemaakt op’ als kalenderdatum zonder tijdverschuiving. Gebruik geen exporttijd, bestandsdatum, DOCX-datum of ‘Ingestuurd op’ als vervanging. DOCX, scans en afbeeldingen zijn bijlagen. Geen OCR of inhoudelijke DOCX-controle in de eerste versie. Indexeer geen BSN, paspoortinhoud, vrije notities, adressen, contactgegevens of UBO-gegevens zonder afzonderlijk vastgesteld doel.
5. Versleutel ieder document en controleer de integriteit. Publiceer alle relaties en zoekvelden per dossier in één databasetransactie zodra de objecten compleet zijn. Herstel onderbroken publicaties zonder verweesde bestanden zichtbaar te maken. Controleer minimaal één zoekactie, een PDF-preview, download en bijbehorende auditregels.

**Gereed wanneer** de proefrun niets publiceert, de geldige invoer precies één vindbaar dossier oplevert, de gedownloade bytes overeenkomen met het fictieve origineel en een afwijkend RLM-nummer geen treffer oplevert.

## L3 | Verwerk batches en herstel fouten

- Maak meervoudige ZIP-selectie in één venster mogelijk. Verwerk alle geselecteerde ZIP's onder één batch-ID. Laat de importopdracht voor een externe invoermap dezelfde wachtrij gebruiken. Verwerk een grote selectie in begrensde delen, met voortgang per ZIP en beperkte gelijktijdigheid. Houd de wachtrij in PostgreSQL zodat herstart mogelijk is.
- Volg [het importscherm](../../mockups/05-importeren.png) en [de foutweergave](../../mockups/07-importfout.png). Toon wachtrij, actief, afgerond en aandacht nodig. Toon per ZIP uitpakken, rapport herkennen, PDF uitlezen en opslaan. Bied zoeken, filteren, paginering, pauzeren, hervatten en gericht opnieuw proberen aan. Een pauze stopt het starten van nieuwe taken. Laat actieve taken veilig afronden.
- Tel één einduitkomst per ZIP. **Verwerkt = nieuw + ongewijzigd + nieuwe versie + uitgesloten + te controleren.** Totaal = wachtrij + actief + verwerkt. Splits in de details fouten en handmatige controle. Toon publiceerbare dossiers apart van verwerkte ZIP's. Bewaar pogingen in de historie zonder dubbeltelling.
- Houd onleesbare bijlagen herkenbaar en rapporteer ze. Onderscheid ze van een ongeldig hoofdrapport. Bewaar bij identieke inhoud onder verschillende namen elke koppeling. Een herhaalde import maakt geen dubbele dossiers. Nieuwe versies overschrijven niets. Onduidelijke wijzigingen blijven ter controle. Fouten in één ZIP stoppen de overige taken niet.

**Gereed wanneer** de synthetische gevallen uit §6 van de importbrief en extra gevallen voor beschadigde ZIP's, meervoudige kandidaten, accenten, lege PDF's en onderbreking volgens de afgesproken uitkomst worden afgehandeld. Toon aan dat na herstart alle cijfers op ZIP-, dossier- en bestandsniveau aansluiten. Rapporteer geen DOCX-conflict als de DOCX niet wordt uitgelezen.

## L4 | Maak zoeken en documentgebruik compleet

- Volg de [TRIP-mockups](../../mockups/README.md) voor de indeling en [huisstijl](../../assets/huisstijl/). Zoek tijdens typen op alle partijen, dossiernaam en de vier nummers. Toon de rol van iedere gevonden partij, ook de wederpartij. Groepeer treffers per dossier zonder rolverlies. Filter op aanmaakdatum en sorteer op relevantie, naam, nummer of datum. Geen beoordeling, compliancekleur of trajectstatus. Importvoortgang en technische audituitkomsten staan los hiervan.
- Houd de documentenlijst en selectie links bedienbaar terwijl de PDF of afbeelding rechts open is. Open previews alleen op verzoek. Behoud zoektekst, filters en terugkeerpositie. Toon onleesbare bestanden als zodanig. Laat een toegestaan bestand, selectie als ZIP of heel dossier als ZIP downloaden met aantal en omvang vooraf.
- Controleer rechten op ieder document. Weiger gemengde dossiers, gemanipuleerde bestanden en overschrijding van downloadlimieten. Test onderbroken overdrachten en sleutelfouten. Controleer in het lokale auditoverzicht actor, tijd, actie, dossier, bestands-ID's en uitkomst.

**Gereed wanneer** een tester met beide rollen het juiste dossier tussen gelijknamige partijen kan vinden, de rol herkent, een selectie downloadt en terugkeert zonder opnieuw te zoeken. Beheeracties blijven beperkt tot Beheerder.

## L5 | Meet en accepteer de lokale proef

- Schaal op van één dossier naar een gemengde kleine batch, vervolgens 1.000 en uiteindelijk 15.000 synthetische ZIP's. Begin met 45.000–60.000 bestanden en voeg een zwaardere variant met meer bijlagen toe. Controleer vooraf beschikbare ruimte. Genereer de bestanden buiten de repository.
- Meet voorlopig met 20 gelijktijdige gebruikers. Streef voor 95% van de zoekvragen naar maximaal 300 ms serverduur en 600 ms van laatste toetsaanslag tot zichtbare eerste pagina. Meet ook tijdens import en downloads. Rapporteer hardware, bestandsgroottes, doorvoer, geheugen, schijfgebruik, fouten en koude start apart. Deze grenswaarden zijn doelen.
- Onderbreek de import, vervang containers, herstel een versleutelde back-up in een aparte lege testomgeving en verifieer dossierkoppelingen, downloads, sleutelversies, auditregels en tabelrechten. Controleer met unieke fictieve waarden dat geen gegevens in repo, buildcontext, tijdelijke bestanden of technische logs zijn achtergebleven.
- Lever een lokale startgids en een testverslag met meetwaarden, geslaagde en mislukte gevallen, bekende beperkingen en open vragen. De tester moet de proef zelfstandig kunnen herhalen. Markeer een fase pas als voltooid na aangetoonde resultaten.

**Stop na L5.** De lokale oplevering is geen toestemming om echte brongegevens te verwerken, Azure te gebruiken of de dienst beschikbaar te stellen.

## Later | Alleen plannen, nu niet uitvoeren

| Stap | Voorwaarde en resultaat |
| --- | --- |
| Besloten lokale gegevensproef, indien gewenst | Alleen op afzonderlijke opdracht van de eigenaar, na vrijgave van de bronbeschrijving, aantoonbare isolatie uit L0, goedgekeurde authenticatie zonder ontwikkelknop, sleutelbeheer en afspraken over bewaartermijnen. Een bevoegde tester controleert een beperkte selectie buiten bereik van Codex. Alleen geschoonde bevindingen mogen terug. |
| Azure-bèta | Doorloop met Axians de [checklist](../../AXIANS.md). Scheid omgevingen, richt Docker, Entra ID, beide groepen, Key Vault, private documentopslag en herstel in. PostgreSQL blijft in Docker met de audit trail in dezelfde database. Begin met fictieve data en herhaal de rechten- en prestatietests. |
| Productie | Na aparte goedkeuring van gegevensverwerking, beheer, toegang, back-up, herstel en incidentprocedure. Voer een gecontroleerde proefimport uit, controleer de volledigheid van de jaarselectie en leg begin- en einddatum vast. |
| Stop na één gebruiksjaar | Sluit aanmelding, sessies, import en downloads. Controleer overdracht. Trek rechten in en voer per bron, document, database, back-up, log en sleutel de goedgekeurde bewaar- en vernietigingsafspraken uit. |

## Onderbouwing van de opslaggrens

[Docker over toegang tot de daemon](https://docs.docker.com/engine/security/) · [Docker over leesrechten op gekoppelde hostmappen](https://docs.docker.com/engine/storage/bind-mounts/) · [Microsoft over eigendom en beheerdersrechten](https://learn.microsoft.com/en-us/windows/security/threat-protection/security-policy-settings/take-ownership-of-files-or-other-objects)
