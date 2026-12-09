# Squadron BC-cockpit – visie

## Visie
Eén centraal platform voor de BC-afdeling van Squadron, buiten Business Central, dat alles uit het admin center overneemt in een handiger overzicht, met bulkacties over klanten heen, en dat klanten proactief helpt voordat problemen escaleren. Inspiratie: CCMS (directions4partners, MIT) en BC Mission Control (thatnavguy, MIT), als naslagwerk; de code bouwen we zelf.

## Datamodel op hoofdlijnen
Klant → één of meer tenants → één of meer omgevingen. Meestal één tenant met één productieomgeving en drie sandboxes; soms meerdere productieomgevingen per land (bijvoorbeeld Nederland en België).

## Omgevingen en bulkacties
- Eén omgevingenlijst over alle klanten, ook te openen vanuit een klant. Filters: klant, versie, type, land, geplande update, status, beschikbare AppSource-updates, geïnstalleerde app of add-on, versie lager dan.
- Selectie: alle filterresultaten in één keer, daarna individueel aan- of afvinken.
- Bulkacties: alle AppSource-updates uitvoeren, geplande BC-update verschuiven (binnen het toegelaten venster), updatevenster instellen, app installeren of verwijderen, PTE uploaden of inplannen, telemetrie-connectiestring instellen, notificatie-ontvangers beheren, PTE-opruimacties.
- Alleen per omgeving: aanmaken, kopiëren, terugzetten, hernoemen, verwijderen (soft delete, 14 dagen herstelbaar) en herstellen.
- Run-historiek per bulkactie, met resultaat per omgeving en opnieuw proberen van gefaalde omgevingen.

## Add-on-catalogus
Add-ons (Tasklet Factory, Continia Document Capture en Output) als groep app-ID's; een app kan bij meerdere add-ons horen (bijvoorbeeld Continia Core). Per add-on zien wie hem heeft en welke versie, en bulk updaten met respect voor dependencies.

## Opslag en limieten
Gebruik per omgeving tegenover de quota van de tenant, aantal omgevingen tegenover de limiet, dagelijkse momentopname voor trend en voorspelling, waarschuwing bij een drempel, link naar de BC-pagina Table Information.

## App registrations
Per registratie: klant en tenant, waar gebruikt, vervaldatum van secrets en certificaten, laatst gebruikt, eigenaar (intern of extern). Automatische herinneringen (algemene frequentie). Rotatieflow: oude secret als vervangen markeren, opvolgen of de nieuwe in gebruik is, veilig doorgeven via een eenmalige link. Optioneel secrets bewaren (Azure Key Vault of Bitwarden, nog te kiezen).

## Overige features
- Actieve sessies per omgeving met disconnect, en doorklikken naar telemetrie per gebruiker
- App Operations-log, aangevuld met telemetrie en een dagelijkse momentopname van app-versies
- Feature Management via de Automation API
- Maandelijks of driemaandelijks auditrapport voor de klant: SUPER-gebruikers, laatste aanmelding, inactieve gebruikers met licentie
- API Explorer (gedelegeerd, met de rechten van de ingelogde gebruiker), met beschrijvingen uit `$metadata` aangevuld met eigen documentatie
- GitHub en AL-Go: resultaten van Test Next Minor en Next Major, met waarschuwing vóór een geplande update
- Jira Service Desk: tickets per klant en automatisch aangemaakte tickets bij signalen
- Telemetrie (fase 2): taakwachtrijen met retry-logica, integratiefouten, trage prestaties; telemetrie staat standaard bij elke klant
- Interne statistieken per klant, gezondheidsscore, tijdlijn per klant, onboardingchecklist, configuratie-audit (later)

## Technische opzet
Start op Vercel; een latere migratie naar Azure blijft mogelijk. Nog te bepalen: de definitieve hosting, de kluis voor secrets en de drempels voor waarschuwingen.
