# Squadron BC-cockpit – plan versie 2

## Doel van versie 2
Van kijken naar handelen: de eerste bulkacties over klanten heen, veilig en controleerbaar. Daarvoor haalt de cockpit eerst meer gegevens per omgeving op (apps, beschikbare updates, geplande BC-update), zodat je de juiste omgevingen kunt filteren en selecteren.

## Scope
1. **Apps per omgeving**: geïnstalleerde apps (naam, uitgever, versie, type, status) en beschikbare AppSource-updates, opgeslagen met tijdstip van ophalen.
2. **Update-informatie per omgeving**: geplande BC-update (doelversie, datum, uiterste datum), updatevenster (begin, einde, tijdzone).
3. **Omgevingsdetailpagina**: alle gegevens van één omgeving: apps, beschikbare updates, geplande update en updatevenster, met link naar BC en naar het beheercentrum.
4. **Extra filters in de omgevingenlijst**: geplande update (periode), beschikbare AppSource-updates (ja/nee), geïnstalleerde app (naam of uitgever, bv. Continia), versie lager dan.
5. **Selectie**: alle filterresultaten in één keer selecteren, daarna individueel aan- of afvinken.
6. **Bulkactie "AppSource-updates uitvoeren"**: voor de geselecteerde omgevingen alle beschikbare updates van global apps starten, standaard in het updatevenster van de omgeving, met de optie om ze meteen uit te voeren.
7. **Bulkactie "BC-update plannen"**: doelversie en datum van de volgende BC-update kiezen, binnen het toegelaten venster. Daarnaast het updatevenster instellen.
8. **Run-historiek**: per bulkactie wie ze startte, wanneer, met welke parameters, en het resultaat per omgeving; gefaalde omgevingen opnieuw proberen. De status van lopende operaties wordt vanzelf opgevolgd zolang de pagina open staat, en kan ook met een knop vernieuwd worden.
9. **Vernieuwen naar keuze**: bij het vernieuwen kies je zelf of je alleen de omgevingen ophaalt, alleen de details (apps, updates, updatevenster), of alles samen.

## Buiten scope voor versie 2
Apps installeren of verwijderen, PTE's uploaden of opruimen, acties per omgeving (aanmaken, kopiëren, terugzetten, hernoemen, verwijderen), add-on-catalogus met groepen van app-ID's, opslag en limieten, app registrations, telemetrie, Jira, notificatie-ontvangers en achtergrondtaken. De filter op geïnstalleerde app geeft wel al zicht op wie welke add-on heeft.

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
- `acceptIsvEula` is enkel nodig bij installeren, niet bij bijwerken.

## Datamodel (aanvullingen)
- **EnvironmentApp**: id, environmentId, appId, naam, uitgever, versie, type (global, tenant, dev), status, resultaat laatste update, beschikbare versie (null als er geen update is), vereisten voor de update (jsonb), ruwe API-gegevens (jsonb), laatst opgehaald op. Uniek per omgeving en appId; verdwijnt mee met de omgeving.
- **Environment** krijgt: volgende update (doelversie, gekozen datum, uiterste datum, status, updatevenster negeren), updatevenster (begin, einde, tijdzone), en per omgeving het tijdstip en resultaat van de laatste ophaling van deze details.
- **BulkRun**: id, actie, parameters (jsonb), gestart door, gestart op, afgerond op, telling per status.
- **BulkRunItem**: id, runId, environmentId (blijft leeg als de omgeving later verdwijnt), momentopname van klant, tenant en omgevingsnaam, status (wachtend, aangevraagd, gelukt, mislukt, overgeslagen), foutcode en melding, operatie-ID's van BC (jsonb), tijdstippen.

## Rechten en veiligheid
- Alle acties blijven gedelegeerd, met het token van de ingelogde gebruiker. BC controleert de rechten en de klantlogs tonen wie het deed. Een fout op rechten wordt per omgeving getoond, net als in v1.
- **Eerst testen**: werkt een app-update en het plannen van een BC-update gedelegeerd via GDAP, en welke GDAP-rol is daarvoor nodig? De documentatie vermeldt dat sommige app-operaties ook rechten in de omgeving zelf vragen. Eerste test op een sandbox van Casier.
- **Bevestigingsscherm** voor elke bulkactie: aantal omgevingen en klanten, productie en sandbox apart geteld, en een extra vinkje "Ik bevestig de productieomgevingen" als er productie bij zit.
- **Veilige standaard**: app-updates standaard in het updatevenster van de omgeving (meteen uitvoeren is een bewuste keuze in het bevestigingsscherm), afhankelijkheden mee bijwerken (zoals het beheercentrum standaard doet), geen previewversies.
- **Pakketjes**: bulkacties lopen zoals "Alles vernieuwen" in v1: de browser stuurt kleine pakketjes, de server verwerkt die parallel, en elke aanvraag blijft kort. De run en de status per omgeving staan in de database, zodat een onderbroken run zichtbaar blijft en hervat kan worden.
- **Wie mag bulkacties starten**: iedereen die kan aanmelden; BC controleert per klant de rechten. Later eventueel te verfijnen met een Entra-groep of app-rol.

## Voorgestelde volgorde
1. Apps en beschikbare updates ophalen per omgeving, en de omgevingsdetailpagina
2. Update-informatie en updatevenster ophalen; extra filters in de omgevingenlijst
3. Eén schrijfactie per omgeving op de detailpagina: één app bijwerken en de BC-update plannen. Rechten via GDAP testen op een sandbox van Casier
4. Selectie in de omgevingenlijst, bulkactie "AppSource-updates uitvoeren" en run-historiek met opnieuw proberen
5. Bulkacties "BC-update plannen" en "updatevenster instellen"

Na elke stap: kort samenvatten wat er gebouwd is en wat getest moet worden.

## Klaar wanneer
Je kunt over alle klanten filteren op "AppSource-update beschikbaar", die omgevingen selecteren, de updates in bulk starten in het updatevenster, het resultaat per omgeving volgen in de run-historiek en mislukte omgevingen opnieuw proberen. Voor een selectie kun je de geplande BC-update naar een andere datum verschuiven.

## Beslissingen
- **Bulkacties starten**: voorlopig mag iedereen die kan aanmelden dat. Later eventueel verfijnen met een Entra-groep of app-rol (bv. "Cockpit-operator").
- **App-updates**: standaard in het updatevenster van de omgeving, met de optie om ze meteen uit te voeren.
- **Statusopvolging**: beide. De run-historiek volgt de status vanzelf op zolang de pagina open staat, en heeft daarnaast een knop "Status vernieuwen".
- **Vernieuwen**: je kiest zelf: alleen omgevingen, alleen details (apps, updates, updatevenster), of alles samen. De limieten van de Admin Center API zijn nog na te kijken.
