# Squadron BC-cockpit – plan versie 2

## Doel van versie 2
Van kijken naar handelen: de eerste acties op omgevingen, en de eerste bulkactie over klanten heen, veilig en controleerbaar. Daarvoor haalt de cockpit eerst meer gegevens per omgeving op (apps, beschikbare updates, geplande BC-update), zodat je de juiste omgevingen kunt filteren en selecteren.

## Scope
1. **Apps per omgeving**: geïnstalleerde apps (naam, uitgever, versie, type, status) en beschikbare AppSource-updates, opgeslagen met tijdstip van ophalen.
2. **Update-informatie per omgeving**: geplande BC-update (doelversie, datum, uiterste datum), updatevenster (begin, einde, tijdzone).
3. **Omgevingsdetailpagina**: alle gegevens van één omgeving: apps, beschikbare updates, geplande update en updatevenster, met link naar BC en naar het beheercentrum.
4. **Extra filters in de omgevingenlijst**: geplande update (periode), beschikbare AppSource-updates (ja/nee), geïnstalleerde app (naam of uitgever, bv. Continia), versie lager dan.
5. **Acties per omgeving** op de detailpagina: één app bijwerken, alle beschikbare app-updates in één keer uitvoeren, een geplande app-update annuleren, de BC-update plannen. Met de status van lopende app-updates en een lijst met recente acties.
6. **Selectie**: in de omgevingenlijst alle filterresultaten in één keer selecteren, daarna individueel aan- of afvinken.
7. **Bulkactie "BC-update plannen"** voor de geselecteerde omgevingen, met één datum voor allemaal en als uur het begin van het updatevenster van elke omgeving. Twee manieren:
   - **Huidige versie behouden**: de doelversie die nu gekozen is blijft, alleen de datum verschuift.
   - **Eén doelversie voor allemaal**: je kiest een versie; omgevingen die ze niet aanbieden worden overgeslagen.
8. **Updatevenster instellen per omgeving** op de detailpagina: begin, einde (halve uren, minstens 6 uur) en tijdzone uit de lijst van BC. Niet in bulk.
9. **Run-historiek**: per actie wie ze startte, wanneer, met welke parameters, en het resultaat per omgeving; mislukte omgevingen opnieuw proberen.
10. **Vernieuwen naar keuze**: bij het vernieuwen kies je zelf of je alleen de omgevingen ophaalt, alleen de details (apps, updates, updatevenster), of alles samen.

## Buiten scope voor versie 2
App-updates in bulk over omgevingen en klanten heen (per omgeving kan het wel, zie punt 5; in bulk komt later). Apps installeren of verwijderen, PTE's uploaden of opruimen, acties per omgeving (aanmaken, kopiëren, terugzetten, hernoemen, verwijderen), add-on-catalogus met groepen van app-ID's, opslag en limieten, app registrations, telemetrie, Jira, notificatie-ontvangers en achtergrondtaken. De filter op geïnstalleerde app geeft wel al zicht op wie welke add-on heeft.

## Admin Center API (nagekeken op Microsoft Learn, versie v2.29)
Alle paden onder `/admin/v2.29/applications/BusinessCentral/environments/{environmentName}`.

| Doel | Endpoint |
|---|---|
| Geïnstalleerde apps | `GET .../apps` |
| Beschikbare updates van global apps | `GET .../apps/availableUpdates` (met `requirements`: apps die eerst geïnstalleerd of bijgewerkt moeten worden) |
| Global app bijwerken | `POST .../apps/{appId}/update` met `targetVersion` (verplicht, uit `availableUpdates`), `useEnvironmentUpdateWindow`, `installOrUpdateNeededDependencies`, `allowPreviewVersion` |
| Status van een app-operatie | `GET .../apps/{appId}/operations/{operationId}` (scheduled, running, succeeded, failed, canceled, skipped) |
| Geplande app-update annuleren | `POST .../apps/{appId}/update/cancel` |
| Update-informatie | `GET .../updates` (doelversies met `available`, `selected`, `scheduleDetails.selectedDateTime`, `latestSelectableDateTime`, `ignoreUpdateWindow`, `rolloutStatus`) |
| Doelversie en datum kiezen | `PATCH .../updates/{targetVersion}` met `selected`, `scheduleDetails.selectedDateTime`, `scheduleDetails.ignoreUpdateWindow` |
| Updatevenster lezen en instellen | `GET` en `PUT .../settings/upgrade` met `preferredStartTime`, `preferredEndTime`, `timeZoneId` (minstens 6 uur) |

Aandachtspunten uit de documentatie:
- Een app-update is asynchroon: het antwoord bevat een operatie met status `scheduled` of `running`; het eindresultaat volgt later via de operaties.
- Met `useEnvironmentUpdateWindow` loopt de update pas in het updatevenster (status `scheduled`). Microsoft raadt aan app-updates buiten de werkuren te doen.
- Een BC-update kan enkel gepland worden binnen de updateperiode van de huidige versie (`latestSelectableDateTime`). Een datum buiten het updatevenster start in het eerstvolgende venster.
- Een geplande versie die nog niet beschikbaar is, kan enkel gekozen worden, zonder datum.
- `acceptIsvEula` is enkel nodig bij installeren, niet bij bijwerken.

Vastgesteld bij het testen (wijkt af van de documentatie): geïnstalleerde apps hebben `id` in plaats van `appId`; waarden zoals `ga`, `active` en `updatePending` komen in kleine letters of camelCase; een app-update met "meteen" geeft toch eerst `scheduled`; de lijst met apps toont geen lopende operaties, die volgt de cockpit zelf op.

## Datamodel (aanvullingen)
- **EnvironmentApp**: id, environmentId, appId, naam, uitgever, versie, type (global, tenant, dev), status, resultaat laatste update, beschikbare versie (null als er geen update is), vereisten voor de update (jsonb), ruwe API-gegevens (jsonb), laatst opgehaald op. Uniek per omgeving en appId; verdwijnt mee met de omgeving.
- **Environment** krijgt: volgende update (doelversie, gekozen datum, uiterste datum, status, updatevenster negeren), alle doelversies (jsonb), updatevenster (begin, einde, tijdzone), en per omgeving het tijdstip en resultaat van de laatste ophaling van deze details.
- **BulkRun**: id, actie, parameters (jsonb), gestart door, gestart op, afgerond op. Vanaf stap 4 ook: de run waarvan dit een nieuwe poging is.
- **BulkRunItem**: id, runId, environmentId (blijft leeg als de omgeving later verdwijnt), momentopname van klant, tenant en omgevingsnaam, app, van- en naar-versie, status (wachtend, bezig, aangevraagd, gelukt, mislukt, overgeslagen), operatie-ID en -status van BC, foutcode en melding, tijdstippen. Vanaf stap 4 ook: de vorige en de nieuwe geplande datum van de BC-update.

## Rechten en veiligheid
- Alle acties blijven gedelegeerd, met het token van de ingelogde gebruiker. BC controleert de rechten en de klantlogs tonen wie het deed. Een fout op rechten wordt per omgeving getoond, net als in v1.
- **Getest in stap 3**: app-updates, annuleren en de BC-update plannen werken gedelegeerd via GDAP (rol Dynamics 365 Business Central Administrator). Voor app-operaties kan in de omgeving ook de permissieset EXTEND. MGT. - ADMIN nodig zijn.
- **Bevestigingsscherm** voor elke bulkactie: aantal omgevingen en klanten, productie en sandbox apart geteld, wat er per omgeving gaat gebeuren en welke overgeslagen worden, en een extra vinkje "Ik bevestig de productieomgevingen" als er productie bij zit.
- **Veilige standaard**: app-updates standaard in het updatevenster van de omgeving (meteen uitvoeren is een bewuste keuze), afhankelijkheden mee bijwerken (zoals het beheercentrum standaard doet), geen previewversies. Een BC-update in bulk plant altijd op het begin van het updatevenster en nooit buiten het venster.
- **Pakketjes**: bulkacties lopen zoals "Alles vernieuwen" in v1: de browser stuurt kleine pakketjes, de server verwerkt die, en elke aanvraag blijft kort. De run en de status per omgeving staan in de database, zodat een onderbroken run zichtbaar blijft.
- **Schrijfacties niet herhalen**: bij een time-out of serverfout wordt een schrijfactie niet automatisch opnieuw gestuurd; de melding zegt dat ze mogelijk toch gelukt is.
- **Wie mag acties starten**: iedereen die kan aanmelden; BC controleert per klant de rechten. Later eventueel te verfijnen met een Entra-groep of app-rol.

## Voorgestelde volgorde
1. Apps en beschikbare updates ophalen per omgeving, en de omgevingsdetailpagina (klaar)
2. Update-informatie en updatevenster ophalen; extra filters in de omgevingenlijst (klaar)
3. Acties per omgeving op de detailpagina: één app of alle apps bijwerken, annuleren, de BC-update plannen, statusopvolging en recente acties. Rechten via GDAP getest (klaar)
4. Selectie in de omgevingenlijst, bulkactie "BC-update plannen" (beide manieren) en run-historiek met opnieuw proberen (klaar)
5. Updatevenster instellen per omgeving ("Wijzigen" op de detailpagina) (klaar)

Na elke stap: kort samenvatten wat er gebouwd is en wat getest moet worden.

## Klaar wanneer
Je kunt over alle klanten filteren op bijvoorbeeld "volgende update tussen deze datums", die omgevingen selecteren en de geplande BC-update in één keer naar een andere datum verschuiven, telkens op het begin van hun updatevenster. Het resultaat per omgeving staat in de run-historiek en mislukte omgevingen probeer je opnieuw. Per omgeving stel je het updatevenster in. Per omgeving voer je app-updates uit en volg je ze op.

## Beslissingen
- **Acties starten**: voorlopig mag iedereen die kan aanmelden dat. Later eventueel verfijnen met een Entra-groep of app-rol (bv. "Cockpit-operator").
- **App-updates**: standaard in het updatevenster van de omgeving, met de optie om ze meteen uit te voeren. Per omgeving ook "alle updates uitvoeren".
- **App-updates in bulk over omgevingen heen**: nu niet, later.
- **BC-update plannen in bulk**: beide manieren (huidige versie behouden of één doelversie voor allemaal); één datum voor alle omgevingen, het uur is het begin van het updatevenster van elke omgeving.
- **Updatevenster**: alleen per omgeving, niet in bulk. Tijdzone uit de lijst van BC (`GET .../applications/settings/timezones`), standaard de huidige tijdzone van de omgeving; uren in stappen van een half uur.
- **Statusopvolging van app-updates**: knop "Status vernieuwen" op de detailpagina; "Details vernieuwen" volgt ook de status op.
- **Vernieuwen**: je kiest zelf: alleen omgevingen, alleen details (apps, updates, updatevenster), of alles samen.
