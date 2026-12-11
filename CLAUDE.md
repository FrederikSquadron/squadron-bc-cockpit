# Squadron BC-cockpit

## Project
Squadron BC-cockpit is een intern webplatform voor de Business Central-afdeling van Squadron (squadron.be). Het geeft per klant een overzicht van tenants en omgevingen en voert acties uit via de Business Central Admin Center API, ook in bulk over meerdere klanten heen. Het platform draait buiten Business Central.

## Documentatie
- `docs/visie.md`: volledige productvisie en alle geplande features
- `docs/v1-plan.md`: scope en opbouw van de eerste versie (afgerond)
- `docs/v2-plan.md`: scope en opbouw van versie 2 (afgerond)
- `docs/v3-plan.md`: scope en opbouw van versie 3 (afgerond)
- `docs/v4-plan.md`: scope en opbouw van versie 4 (huidige versie)
- `README.md`: lokaal opstarten, scripts en projectstructuur
- @AGENTS.md: Next.js 16 wijkt af van oudere versies (o.a. `proxy.ts` i.p.v. middleware, Cache Components); lees eerst de docs in `node_modules/next/dist/docs/`

## Technische keuzes
- Next.js (App Router) met TypeScript, gehost op Vercel
- Aanmelden met Microsoft Entra ID (Auth.js of MSAL), via een bestaande multi-tenant app registration van Squadron
- Postgres als database (bijvoorbeeld Neon via Vercel), met een ORM zoals Drizzle of Prisma
- Een latere migratie naar Azure moet mogelijk blijven: hou de logica voor Microsoft-API's en de database gescheiden van de interface, en gebruik geen Vercel-specifieke features waar dat niet nodig is

## Afspraken
- Interface in het Nederlands, code en commentaar in het Engels
- Geen secrets in code of repository; alles via environment variables (`.env.local` staat in `.gitignore`)
- Aanroepen naar klantomgevingen gebeuren gedelegeerd, met het token van de ingelogde gebruiker, zodat BC zelf de rechten controleert en de klantlogs tonen wie het deed. App-only enkel voor achtergrondtaken, later
- API-versies en endpoints altijd nakijken in de officiële Microsoft-documentatie (Microsoft Learn) in plaats van ze te raden
- Kleine, afgeronde stappen; na elke stap kort samenvatten wat er gebouwd is en wat getest moet worden
