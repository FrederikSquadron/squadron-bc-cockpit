# Squadron BC-cockpit – plan versie 4

## Doel van versie 4
Drie dingen die nu nog in het Admin Center gebeuren, komen naar de cockpit:
- zien hoeveel opslag elke klant gebruikt tegenover zijn quota;
- een PTE (.app-bestand) uploaden en laten installeren;
- een app verwijderen uit een omgeving.

## Scope
1. **Opslag en limieten**
   - **Ophalen**: bij het vernieuwen van een tenant haalt de cockpit ook de opslag per omgeving op (`usedstorage`) en de quota van de tenant (`quotas`).
   - **Omgevingenlijst**:
     - een kolom "Opslag";
     - een filter "Opslag boven drempel".
   - **Per klant**:
     - de totale opslag tegenover de quota, met een balk;
     - het aantal productie- en sandboxomgevingen tegenover het toegelaten aantal;
     - een waarschuwing vanaf 70% van de quota (oranje) en vanaf 85% (rood);
     - per omgeving een link naar de pagina Table Information in BC.
   - **Momentopname**: bij elk vernieuwen bewaart de cockpit de opslag per omgeving, zodat later een trend kan volgen. Een dagelijkse momentopname vraagt een achtergrondtaak en blijft buiten scope.
2. **PTE uploaden en installeren**
   - **Waar**: vanuit de omgevingspagina, voor één omgeving of voor meerdere omgevingen van dezelfde klant, bv. eerst sandbox en dan productie.
   - **Het .app-bestand**:
     - de cockpit leest naam, uitgever, app-ID en versie uit het bestand;
     - hij vergelijkt die met de geïnstalleerde versie;
     - hij waarschuwt als de versie niet hoger is: BC weigert dezelfde app-ID en versie twee keer.
   - **Keuzes**:
     - **Wanneer**: meteen of in het updatevenster (standaard). Voor een update van een bestaande PTE kan ook "bij de volgende minor of major update". Een nieuwe PTE kan niet bij een volgende update.
     - **Sync mode**: "Add" (standaard). "Force sync" kan gegevens van de app verwijderen en vraagt een extra bevestiging.
   - **Bevestiging**:
     - een verplicht vinkje voor de voorwaarden (`acceptIsvEula`); de historiek bewaart wie het aanvaardde;
     - bij productie het bevestigingsvinkje zoals bij de andere acties.
   - **Opvolging**: de upload geeft een operatie terug (`running` of `scheduled`). Je volgt ze op met "Status vernieuwen" en in de run-historiek.
   - **Annuleren**: een geplande installatie annuleer je vanuit de omgevingspagina.
3. **App verwijderen per omgeving**
   - **Voor wie**: per app op de omgevingspagina, voor AppSource-apps en PTE's.
   - **Voorvertoning**: de apps die mee verwijderd moeten worden omdat ze ervan afhangen (`uninstallRequirements`).
   - **Volgorde**: afhankelijke apps eerst.
   - **Bevestiging**: een bevestiging; bij productie het bevestigingsvinkje.
   - **Gegevens**: de gegevens van de app blijven altijd behouden. "Ook gegevens verwijderen" is bewust niet voorzien, omdat je dat alleen met een point-in-time restore terugdraait.
   - **Opvolging**: run-historiek, "Status vernieuwen" en opnieuw proberen, zoals bij de app-updates.

## Buiten scope voor versie 4
- Add-ons of apps in bulk installeren of verwijderen, over klanten heen.
- Een AppSource-app installeren op een omgeving die hem nog niet heeft.
- PTE's opruimen (unpublish) en previewversies.
- Acties op omgevingen zelf: aanmaken, kopiëren, terugzetten, hernoemen en verwijderen.
- App registrations, telemetrie, Jira en notificatie-ontvangers.
- Achtergrondtaken, dus ook geen dagelijkse momentopname van de opslag.

## Admin Center API (nagekeken op Microsoft Learn, versie v2.29)
Paden per omgeving staan onder `/admin/v2.29/applications/BusinessCentral/environments/{environmentName}`.

| Doel | Endpoint |
|---|---|
| Opslag van alle omgevingen van de tenant | `GET /admin/v2.29/environments/usedstorage`: `{ value: [{ environmentType, environmentName, applicationFamily, databaseStorageInKilobytes }] }` |
| Opslag van één omgeving | `GET /admin/v2.29/applications/BusinessCentral/environments/{environmentName}/usedstorage` |
| Quota van de tenant | `GET /admin/v2.29/environments/quotas` |
| PTE uploaden en installatie plannen (nieuw in v2.29) | `POST .../apps/pteInstall` (`multipart/form-data`, met .app-bestand, `deploymentSchedule`, sync mode en `acceptIsvEula`). Geeft een operatie: `running` bij meteen, anders `scheduled` |
| Geplande PTE-installatie annuleren (v2.29) | `POST .../apps/{appId}/removeScheduledPteVersion` met `targetVersion` en `scheduleKind` (`UpdateWindow`, `NextMinorUpdate`, `NextMajorUpdate`) |
| App verwijderen | `POST .../apps/{appId}/uninstall` |
| Apps die eerst verwijderd moeten worden | `GET .../apps/{appId}/uninstallRequirements` (gebruiken we al) |
| Status van een app-operatie | `GET .../apps/{appId}/operations/{operationId}` (gebruiken we al) |

Aandachtspunten:
- Nog na te kijken bij het bouwen, en live te testen zoals bij `uninstallRequirements`:
  - de vorm van het antwoord van `quotas`;
  - de exacte velden van `pteInstall` en `uninstall`.
- `databaseStorageInKilobytes` is `-1` als de berekening mislukte. De cockpit toont dan "onbekend".
- Regels van Microsoft voor capaciteit:
  - standaard 80 GB, plus 3 GB per Premium-licentie, 2 GB per Essentials-licentie en 1 GB per Device-licentie;
  - 1 productie- en 3 sandboxomgevingen inbegrepen; elke extra productieomgeving geeft 3 sandboxen en 4 GB extra.

  Boven de quota kun je geen omgevingen meer aanmaken of kopiëren, maar de bestaande omgevingen blijven werken.
- Een PTE geüpload via het Admin Center is pas op de pagina Extension Management van de omgeving zichtbaar na de installatie, en omgekeerd. Gebruik voor één omgeving dus één manier.
- Per deploymentschema kan er maar één versie van dezelfde PTE gepland staan.
- **Bestandsgrootte**:
  - Vercel aanvaardt maximaal 4,5 MB per aanvraag;
  - server actions aanvaarden standaard maar 1 MB.

  De upload loopt daarom via een eigen route. Grotere .app-bestanden worden met een duidelijke melding geweigerd.
- Het .app-bestand wordt niet bewaard. Voor meerdere omgevingen stuurt de browser hetzelfde bestand naar elke omgeving. Opnieuw proberen vraagt het bestand dus opnieuw.

## Datamodel (aanvullingen)
- **StorageSnapshot**: environmentId, gebruikte opslag in kB (leeg als onbekend), tijdstip.
- **Tenant**: de quota uit de laatste ophaling (opslag en aantal omgevingen) en het tijdstip.
- **BulkRun**: twee nieuwe acties:
  - `pte_install`, met de parameters `{ appId, name, publisher, version, deploymentSchedule, syncMode, acceptedEula }`;
  - `app_uninstall`, met de parameters `{ appId, name }`.

  De items blijven één per app per omgeving, met operatie-ID en status.

## Rechten en veiligheid
- Alles blijft gedelegeerd, met het token van de ingelogde gebruiker. PTE's via het Admin Center vragen alleen adminrechten op het Admin Center, geen extra rechten in de omgeving.
- **Veilige standaard**:
  - in het updatevenster;
  - sync mode "Add";
  - gegevens nooit verwijderen;
  - een schrijfactie wordt niet herhaald na een time-out of serverfout.
- Productie vraagt altijd een extra bevestiging.

## Voorgestelde volgorde
1. **Opslag en limieten**: ophalen bij het vernieuwen van een tenant, kolom en filter in de omgevingenlijst, opslag tegenover quota per klant, waarschuwing vanaf 70% en 85% en momentopnames.
2. **PTE uploaden en installeren**: .app-bestand inlezen, keuzes, bevestiging, upload per omgeving, opvolging en geplande installaties annuleren.
3. **App verwijderen per omgeving**: voorvertoning van de afhankelijke apps, verwijderen in de juiste volgorde, opvolging.

Na elke stap: kort samenvatten wat er gebouwd is en wat getest moet worden.

## Klaar wanneer
- Je ziet per klant hoeveel opslag hij gebruikt tegenover zijn quota en hoeveel omgevingen hij heeft tegenover zijn limiet, en je vindt meteen de klanten boven 70% of 85%.
- Je uploadt een nieuwe versie van een PTE naar de sandbox en daarna naar productie van een klant, in het updatevenster, en volgt op of het lukte.
- Je verwijdert een app uit een omgeving, samen met de apps die ervan afhangen, zonder gegevens te verliezen.

## Beslist
- **Volgorde**: opslag en limieten, dan PTE's, dan app verwijderen. Add-ons in bulk installeren of verwijderen blijft buiten scope.
- **Gegevens van een app**: worden nooit verwijderd vanuit de cockpit.
- **Drempels voor de opslagwaarschuwing**: 70% (oranje) en 85% (rood). Eerst 80%, aangepast na het testen.
