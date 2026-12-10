# Squadron BC-cockpit – plan versie 1

## Stand van zaken (10/12/2026)
Alle vijf stappen zijn gebouwd en getest (lokaal en op Vercel); het criterium onder "Klaar wanneer" is gehaald.

Afwijkingen en aanvullingen op het plan:
- Klanten en tenants kunnen ook geïmporteerd worden uit de GDAP-relaties (Microsoft Graph).
- De Environment-tabel bewaart naast de velden uit het datamodel ook ring, locatie, web-URL, updatevensters en het volledige API-antwoord (jsonb). Een tenant onthoudt wanneer en met welk resultaat de omgevingen laatst opgehaald zijn.
- Ontbreekt de consent in een klanttenant, dan toont de klantpagina een link om die te geven; daarna worden de omgevingen meteen opgehaald.
- "Alles vernieuwen" verwerkt de tenants in pakketjes van 3 (parallel op de server), zodat geen enkele aanvraag lang duurt.

Openstaande punten:
- **Consent per klant**: nu moet de app in elke klanttenant apart toestemming krijgen. Op grote schaal is de app in de AdminAgents-groep plaatsen (pre-consent) te bekijken.
- **Migraties** draaien niet automatisch bij een deploy (zie README).
- **GDAP-rollen**: wie omgevingen ophaalt, heeft per klant een rol met Business Central-beheerrechten nodig; dat beheer gebeurt buiten de cockpit.


## Doel van versie 1
Aantonen dat aanmelden en het uitlezen van klantomgevingen via GDAP werkt, met een bruikbare omgevingenlijst over alle klanten heen. Versie 1 is alleen-lezen.

## Scope
1. **Aanmelden** met Entra ID (Squadron-account).
2. **Klanten beheren**: klant toevoegen, wijzigen, verwijderen (naam, eventueel Jira-sleutel voor later).
3. **Tenants per klant**: één of meer tenants per klant (tenant-ID en een herkenbare naam). Meestal één tenant, uitzonderlijk meerdere.
4. **Omgevingen ophalen** via de Admin Center API per tenant: naam, type (productie of sandbox), versie, land, status. Opslaan in de database met tijdstip van ophalen; handmatig vernieuwen met een knop.
5. **Omgevingenlijst**: één pagina met alle omgevingen van alle klanten. Filters op klant, type, versie, land en status. Dezelfde pagina opent vanuit een klant met die klant als vooringesteld filter.
6. **Klantpagina**: klantgegevens, tenants en omgevingen van die klant.

## Buiten scope voor versie 1
Bulkacties, app registrations, add-on-catalogus, opslagbewaking, Jira, telemetrie, Automation API, achtergrondtaken en notificaties.

## Datamodel
- **Customer**: id, naam, aangemaakt op
- **Tenant**: id, customerId, entraTenantId, naam
- **Environment**: id, tenantId, naam, type, versie, land, status, laatst opgehaald op

## Authenticatie: aandachtspunten
- De app registration moet multi-tenant zijn en de nodige machtigingen voor Dynamics 365 Business Central hebben (nakijken in de documentatie welke gedelegeerde scopes de Admin Center API vraagt).
- Redirect-URI's toevoegen voor de Vercel-URL en voor localhost.
- Om een klanttenant aan te spreken via GDAP wordt het token aangevraagd bij de authority van die klanttenant (`login.microsoftonline.com/<klant-tenant-id>`), niet bij de Squadron-tenant. Dit als eerste uittesten.
- Fouten duidelijk tonen per tenant: geen toegang, GDAP-relatie ontbreekt, of de app is niet toegestaan bij de klant.

## Voorgestelde volgorde
1. Next.js-project opzetten, deployen naar Vercel, aanmelden met Entra ID werkend krijgen
2. Database en datamodel, klanten en tenants beheren
3. Eén testtenant: omgevingen ophalen via de Admin Center API (GDAP-token testen)
4. Omgevingenlijst met filters
5. Klantpagina met doorklik naar de gefilterde omgevingenlijst

## Klaar wanneer
Je kunt inloggen, twee of meer klanten met hun tenant toevoegen, hun omgevingen ophalen, en in de omgevingenlijst filteren op type en versie over alle klanten heen.
