# Squadron BC-cockpit

Intern webplatform van de BC-afdeling van Squadron: tenants en omgevingen per klant, via de Business Central Admin Center API. Zie [docs/visie.md](docs/visie.md) en [docs/v1-plan.md](docs/v1-plan.md).

Stack: Next.js 16 (App Router, TypeScript), MSAL Node (Entra ID), Postgres (Neon) met Drizzle, Tailwind CSS. Gehost op Vercel.

## Wat het doet (versie 1, alleen-lezen)

- **Klanten** (`/klanten`): klanten en hun tenants beheren, of importeren uit de GDAP-relaties van Squadron. De lijst toont per klant het aantal omgevingen en of er tenants nog nooit of zonder succes opgehaald zijn.
- **Klantpagina**: omgevingen per tenant ophalen via de Admin Center API (gedelegeerd, met je eigen account), foutmeldingen per tenant en een link om consent te geven in de klanttenant.
- **Omgevingen** (`/omgevingen`): alle omgevingen van alle klanten, met filters op klant, type, versie, land en status (in de URL, dus deelbaar) en "Alles vernieuwen".

## Lokaal opstarten

1. Node 24 en pnpm.
2. `pnpm install`
3. Kopieer `.env.example` naar `.env.local` en vul alle waarden in (uitleg staat in het bestand).
4. `pnpm db:migrate` om de tabellen aan te maken.
5. `pnpm dev` en open http://localhost:3000

## Scripts

| Script | Doel |
|---|---|
| `pnpm dev` | Ontwikkelserver |
| `pnpm build` / `pnpm start` | Productiebuild / starten |
| `pnpm lint`, `pnpm typecheck`, `pnpm test` | ESLint, TypeScript, Vitest |
| `pnpm db:generate` | Migratie genereren na een wijziging in `src/server/db/schema.ts` |
| `pnpm db:migrate` | Migraties uitvoeren op de database uit `.env.local` |

Migraties draaien (voorlopig) niet automatisch bij een deploy: voer `pnpm db:migrate` uit tegen de productiedatabase na een schemawijziging.

## Structuur

```
src/app/          interface (Nederlands); route handlers onder api/auth
src/server/       servercode: config (env), auth (MSAL, sessies, tokens), db (Drizzle),
                  customers (klanten/tenants), graph (Microsoft Graph, GDAP),
                  bc-admin (Business Central Admin Center API), environments (omgevingen ophalen)
src/proxy.ts      stuurt bezoekers zonder sessiecookie naar /login
drizzle/          SQL-migraties
```

Logica voor Microsoft-API's en de database staat in `src/server/` en blijft los van de interface, zodat een latere verhuis naar Azure mogelijk blijft.

## App registration (Entra ID)

- Platform **Web**, redirect-URI's `http://localhost:3000/api/auth/callback` en `https://<productie-url>/api/auth/callback`
- Multi-tenant, client secret
- Gedelegeerde Microsoft Graph-machtigingen: `User.Read` en `DelegatedAdminRelationship.Read.All` (admin consent in de Squadron-tenant; nodig voor "Importeren uit GDAP")
- Gedelegeerde machtiging op **Dynamics 365 Business Central** (`user_impersonation`), met admin consent in de Squadron-tenant; nodig voor "Omgevingen ophalen". Het token wordt gevraagd met scope `https://api.businesscentral.dynamics.com/.default`
- Per klanttenant moet de app toestemming (consent) hebben, en je account heeft via GDAP een rol met Business Central-beheerrechten nodig (bv. Dynamics 365 Business Central Administrator). Ontbreekt de consent, dan toont de klantpagina een link om die te geven
- Aanmelden kan alleen met een account van de Squadron-tenant (`AUTH_ENTRA_TENANT_ID`); gasten en andere tenants worden geweigerd
