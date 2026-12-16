# Reglab Search | Aanvragen en afspraken met Axians

**Status** — Concept voor overleg. Er is niets aangevraagd of ingericht. Axians beheert de Azure-omgeving. De opdrachtgever bepaalt wie toegang krijgt en welke gegevens worden verwerkt. Houd bij wijzigingen in het ontwerp deze lijst actueel. Noteer per punt de verantwoordelijke, het besluit, de datum en eventueel het ticketnummer. Neem geen geheimen, gebruikerslijsten of dossiergegevens op in dit bestand.

**Doel** — Tijdelijk intern zoekarchief voor één jaar aan brongegevens. Ongeveer 15.000 dossiers en 45.000–60.000 bestanden. Na één jaar gebruik stopt de applicatie. Ontwikkeling gebeurt buiten Azure met verzonnen gegevens. Voor de eerste lokale proef hoeft Axians niets aan te maken.

## 1. Voor het plannen van de bèta

- [ ] **Eigenaar** bevestigt start- en stopdatum, bronperiode, toegestane zoekvelden, downloadlimieten, gewenste bereikbaarheid en verantwoordelijke voor beëindiging. Geef alleen geaggregeerde omvang, grootste bestand, grootste dossier en verwachte gelijktijdigheid door.
- [ ] **Axians** adviseert over een toegestane EU-regio voor hosting, gegevens, logboeken en back-ups. Benoem afwijkingen, beheerlocaties, benodigde licenties, doorlooptijd en eenmalige, maandelijkse en resterende kosten na sluiting.
- [ ] **Axians en eigenaar** wijzen beheerders aan voor groepslidmaatschap, uitrol, sleutels, back-ups en incidenten. Leg vast wie toegang kan verlenen of zichzelf extra rechten kan toekennen, wie dit controleert en hoe spoedintrekking werkt.

## 2. Microsoft-aanmelding en rechten

- [ ] **Axians** maakt voor de bèta een Microsoft Entra-appregistratie voor de eigen tenant met OpenID Connect en bijbehorende Enterprise application. Verplicht toewijzing. Pas het organisatiebeleid voor MFA en toegestane apparaten toe. Maak later een gescheiden productieconfiguratie.
- [ ] **Ontwikkelteam** levert per omgeving de basis-URL, precieze aanmeld- en afmeldadressen, benodigde API-machtigingen en gewenste sessieduur aan. Vraag geen brede Microsoft Graph-rechten voor normale rolcontrole.
- [ ] **Axians** definieert app-rollen en koppelt de onderstaande beveiligingsgroepen. Controleer Entra ID P1/P2 voor groepstoewijzing. Gebruik directe groepsleden. Bij ontbreken van de juiste licentie kunnen gebruikers rechtstreeks aan rollen worden toegewezen.
- [ ] **Axians** configureert voor het afzonderlijk draaiende documentonderdeel een eigen API-doelgroep, gedelegeerde machtiging en toepasselijke rollen op de API. Alleen de aangewezen client met geldige gebruikerscontext krijgt toegang. Bevestig welke toestemming nodig is. Geen vrijgave via een los app-token.
- [ ] **Axians** levert tenant-ID, client-ID's, API-doelgroep, rolwaarden, toegestane URL's en de gekozen methode voor veilige clientauthenticatie terug. Gebruik voor eventueel benodigde referenties de goedgekeurde kluis. Deel geen secrets per e-mail of in Git.

| Entra-groep | App-rol | Bevoegdheden |
| --- | --- | --- |
| Reglab Gebruikers | Gebruiker | Zoeken, dossiers en previews bekijken en bestanden afzonderlijk of per dossier als ZIP downloaden |
| Reglab Beheerders | Beheerder | Alle gebruikersrechten plus import starten, voortgang en uitzonderingen behandelen en de audit trail bekijken en filteren |

Er zijn precies twee groepen. De rol Beheerder omvat alle rechten van Gebruiker zonder dubbel lidmaatschap. Zonder een van beide rollen geen toegang. Geen afzonderlijk downloadrecht. Geen van beide rollen geeft rechten op sleutelbeheer, wijziging van de audit trail of verwijdering van dossiers. De downloadlimieten gelden voor beide groepen.

## 3. Docker-hosting en Azure-diensten voor de bèta

| Gereed | Gevraagde voorziening | Controle bij oplevering |
| --- | --- | --- |
| [ ] | Door Axians beheerde Linux-hosting met Docker Engine en Compose. Next.js, documentdienst, tijdelijke importtaak en PostgreSQL draaien elk in een eigen container | Controleer TLS, versies, patchbeheer, herstart, geheugenlimieten, CPU, vrije schijfruimte en streaming. Geen lokale testlogin in bèta of productie |
| [ ] | Geïsoleerde omgeving voor de documentcontainer met eigen sleutelrechten | Gebruik bijvoorbeeld een aparte VM. Op één Azure-VM kunnen alle processen de identiteiten van de VM benutten. Test dat de zoek- en importcontainers geen sleutels kunnen uitpakken |
| [ ] | Zelfbeheerde PostgreSQL-container met pg_trgm, persistent volume op versleutelde SSD en private verbindingen | Geen publieke databasepoort. Scheid lees-, import- en beheerrechten. Beperk inzage in leesbare zoekvelden. Geen zoektekst in diagnostiek |
| [ ] | PostgreSQL-beheer en herstel door Axians | Leg versiebeleid, monitoring, maximale uitvaltijd en toelaatbaar gegevensverlies vast. Plan consistente versleutelde back-ups buiten de host en test herstel op een lege host, ook na een import |
| [ ] | Afgeschermde aanleverlocatie en private Azure Blob Storage zonder publieke leestoegang | Documenten zijn ook op applicatieniveau versleuteld. Geen losse leesbare bron-ZIP na afloop buiten afgesproken bronbeheer |
| [ ] | Azure Key Vault met niet-exporteerbare hoofdsleutel voor documentversleuteling, versiebeheer, herstelbeveiliging, logging en bewaking | Geen privésleutel in de app. Test uitpakken, weigering, herstel en rotatie. Beperk toegang tot oude sleutelversies tot het noodzakelijke |
| [ ] | Eén tabel `audit_log` in de bestaande PostgreSQL-database in Docker. Geen afzonderlijke auditdienst of extra opslag aanvragen | Scheid de tabeleigenaar van de applicatieaccounts. Controleer toegangsrechten, retentie, groei, back-up en herstel. Leg vast wie als technisch beheerder de bescherming kan omzeilen |
| [ ] | Monitoring van aanmeldingen, rolwijzigingen, sleutelgebruik, downloads, fouten, kosten en onvolledige auditregistratie | Spreek drempels, opvolging, melding van incidenten en een noodstop af. Geen inhoud, bestandsnamen, zoektermen of tokens in de logs |

### Minimale rechten per dienstidentiteit

- **Zoekapp** leest vrijgegeven zoekgegevens en mag auditgebeurtenissen toevoegen. Geen documentontsleuteling, geen beheertoegang tot de kluis.
- **Documentdienst** leest alleen vereiste documentverwijzingen en objecten, mag de bijbehorende gegevenssleutels uitpakken en auditgebeurtenissen toevoegen. Controleert zelfstandig de gebruikerscontext, rol, koppeling aan één dossier en limieten.
- **Importtaak** leest de aanleverlocatie en schrijft documenten en metadata. Mag auditgebeurtenissen toevoegen. Mag gegevenssleutels verpakken. Geen algemeen recht om bestaande documenten te ontsleutelen. Activeer alleen voor toegestane importmomenten.
- **Tabelrechten.** Webapp, documentdienst en importtaak krijgen op `audit_log` uitsluitend `INSERT`. Gebruik voor het auditoverzicht een technische leesrol met alleen `SELECT`. Alleen Reglab Beheerders mogen het overzicht openen. Voorkom ook indirecte wijziging of verwijdering. Volledige controle over database of host kan de bescherming omzeilen. Geef reguliere gebruikers geen rechtstreekse toegang tot de database, opslag of Key Vault.

## 4. Acceptatie en beëindiging

- [ ] **Bèta** test Gebruiker en Beheerder elk zonder tweede groepslidmaatschap. Beide kunnen alle vrijgegeven dossiers zoeken en downloaden. Alleen Beheerder kan importeren en de audit trail bekijken. Controleer weigering zonder rol, sessie-intrekking en blokkering van rechtstreekse onbevoegde verzoeken. De zoekdienst mag geen documenten ontsleutelen en de documentdienst mag zonder geldige gebruikerscontext niets vrijgeven.
- [ ] **Bèta** meet de zoekduur met 15.000 dossiers, 60.000 bestanden en voorlopig 20 gelijktijdige gebruikers. Toets ook ZIP-download, onderbroken overdracht, begrenzing van bulkgebruik, uitval van de kluis, weigering van een schrijfactie op `audit_log`, herstel uit back-up en behoud van auditgegevens en tabelrechten. Vervang de databasecontainer met behoud van het volume en controleer daarna alle dossierkoppelingen. Meet ook de responstijd tijdens import.
- [ ] **Vóór productie** legt de eigenaar met privacy, security en Axians vast welke metadata via SQL leesbaar mag zijn, wie beheerrechten heeft en wat de bewaartermijn per gegevenssoort is. Leg de resterende risico's vast. Test met productie-instellingen en fictieve dossiers vóór vrijgave van echte data.
- [ ] **Bij sluiting na één jaar** stopt Axians aanmelding, actieve sessies, import en documenttoegang. Controleer overdracht en blokkeer dienstidentiteiten. Hef ongebruikte diensten, rechten en registraties op. Leg per Docker-volume, kopie, back-up, auditlog en sleutel vast wat nu weg mag, wat nog moet blijven, wie toezicht houdt en wanneer de resterende kosten stoppen. Bevestig verwijdering na afloop. Vernietig geen sleutels die nog voor verplicht herstel of auditinzage nodig zijn.

## Naslag

[Entra-groepstoewijzing](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/assign-user-or-group-access-portal) · [Validatie van tokens](https://learn.microsoft.com/en-us/entra/identity-platform/claims-validation) · [Managed identities](https://learn.microsoft.com/en-us/azure/app-service/overview-managed-identity) · [Key Vault](https://learn.microsoft.com/en-us/azure/key-vault/basic-concepts) · [PostgreSQL-tabelrechten](https://www.postgresql.org/docs/current/ddl-priv.html) · [Docker Compose op een server](https://docs.docker.com/compose/how-tos/production/) · [Docker-volumes](https://docs.docker.com/engine/storage/volumes/) · [PostgreSQL-herstel](https://www.postgresql.org/docs/current/backup.html) · [Bereik van VM-identiteiten](https://learn.microsoft.com/en-us/entra/identity/managed-identities-azure-resources/how-to-use-vm-token)
