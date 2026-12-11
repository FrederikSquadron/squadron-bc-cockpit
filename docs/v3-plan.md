# Squadron BC-cockpit – plan versie 3

## Doel van versie 3
AppSource-updates in bulk, over klanten heen. Add-ons zoals Continia en Tasklet Factory bestaan uit meerdere apps. Daarom legt de cockpit vast welke apps samen een add-on vormen. Zo zie je per add-on wie hem heeft en op welke versie, en werk je hem in één keer bij voor een selectie van omgevingen.

## Scope
1. **Add-on-catalogus**: een add-on is een naam met een groep app-ID's. Een app kan bij meerdere add-ons horen, bv. Continia Core. Je beheert de catalogus zelf in de cockpit:
   - aanmaken, hernoemen en verwijderen;
   - apps toevoegen door te kiezen uit de apps die de cockpit al kent uit de omgevingen (zoeken op naam of uitgever);
   - apps weer verwijderen uit een add-on;
   - afhankelijkheden opzoeken in een gekozen omgeving: per app van de add-on welke apps hij nodig heeft en welke apps hem gebruiken, met een vinkje om ze meteen toe te voegen. Alleen lezen, niets bewaard.
2. **Add-on-overzicht**:
   - per add-on: in hoeveel omgevingen hij staat en hoeveel daarvan een update hebben;
   - per omgeving de geïnstalleerde versie van elke app van de add-on en de beschikbare versie;
   - een verdeling per versie, bv. "Document Capture 27.1: 12 omgevingen".
3. **Filters in de omgevingenlijst**:
   - "Add-on": de omgeving heeft minstens één app van de add-on;
   - "Add-on met update": een app van die add-on heeft een beschikbare update.

   De bestaande filters blijven.
4. **Bulkactie "App-updates uitvoeren"** voor de geselecteerde omgevingen.
   - **Wat**: alle beschikbare AppSource-updates, of alleen de apps van één add-on. Afhankelijkheden worden altijd mee bijgewerkt (`installOrUpdateNeededDependencies`), ook als ze buiten de add-on vallen. Met het vinkje "Zonder Microsoft-apps" (standaard uit) sla je de apps van Microsoft over.
   - **Wanneer**: in het updatevenster van elke omgeving (standaard) of meteen.
   - **Voorvertoning per omgeving**: welke apps van welke naar welke versie gaan. Overgeslagen wordt een omgeving die niet actief is, nooit opgehaald is, of niets bij te werken heeft. Overgeslagen wordt ook een app waarvoor de cockpit al een update aanvroeg die nog niet afgerond is.
   - **Bevestiging**: aantallen per klant, productie en sandbox apart, en een vinkje "Ik bevestig de {n} productieomgevingen". Bij "meteen" waarschuwt de cockpit dat gebruikers in productie gestoord kunnen worden.
5. **Uitvoeren** in pakketjes, zoals bij "BC-update plannen" in bulk:
   - per omgeving eerst de beschikbare updates opnieuw ophalen en opnieuw plannen; is er intussen een nieuwere versie dan in de voorvertoning, dan neemt de cockpit die en vermeldt dat in de historiek;
   - daarna per app een update aanvragen, in de volgorde van de afhankelijkheden;
   - het resultaat per app en per omgeving bewaren in de run.
6. **Opvolging en historiek**: een app-update is asynchroon (eerst `scheduled` of `running`). Daarom krijgt de detailpagina van een run:
   - een knop "Status vernieuwen" die de open operaties van alle omgevingen van de run nagaat;
   - "Mislukte opnieuw proberen" en "Verder uitvoeren", zoals in v2.

## Buiten scope voor versie 3
- Apps installeren of verwijderen, ook een add-on installeren op een omgeving die hem nog niet heeft.
- PTE's uploaden of opruimen, en previewversies.
- Acties op omgevingen zelf (aanmaken, kopiëren, terugzetten, hernoemen, verwijderen).
- Opslag en limieten, app registrations, telemetrie, Jira en notificatie-ontvangers.
- Achtergrondtaken: de cockpit doet niets zonder dat een gebruiker het start, dus ook de statusopvolging blijft op aanvraag.

## Admin Center API (nagekeken op Microsoft Learn, versie v2.29)
Alle paden onder `/admin/v2.29/applications/BusinessCentral/environments/{environmentName}`. Het zijn dezelfde endpoints als de app-acties per omgeving in v2.

| Doel | Endpoint |
|---|---|
| Geïnstalleerde apps | `GET .../apps` |
| Beschikbare updates van global apps | `GET .../apps/availableUpdates`, met `requirements`: de apps die eerst geïnstalleerd of bijgewerkt moeten worden |
| Global app bijwerken | `POST .../apps/{appId}/update` met `targetVersion` (verplicht, uit `availableUpdates`), `useEnvironmentUpdateWindow`, `installOrUpdateNeededDependencies`, `allowPreviewVersion` |
| Status van een app-operatie | `GET .../apps/{appId}/operations/{operationId}` |
| Geplande app-update annuleren | `POST .../apps/{appId}/update/cancel` |
| Apps die van een app afhangen | `GET .../apps/{appId}/uninstallRequirements` (v2.25+); omgedraaid geeft dat de afhankelijkheden van een app |

Aandachtspunten:
- `targetVersion` is altijd verplicht; "naar de laatste versie" bestaat niet. Daarom haalt de cockpit vlak voor het bijwerken de beschikbare updates opnieuw op.
- Afhankelijkheden worden bijgewerkt naar de laatste versie die compatibel is met de omgeving, niet naar de minimaal vereiste versie.
- Met `useEnvironmentUpdateWindow` blijft de operatie `scheduled` tot het venster. Ook "meteen" gaf in v2 eerst `scheduled`.
- Uit v2: geïnstalleerde apps hebben `id` in plaats van `appId`, en waarden komen in kleine letters of camelCase.
- Vastgesteld bij het testen: `uninstallRequirements` geeft `{ requirements: [...] }` in plaats van `{ value: [...] }`, met het apptype in `appType` (bv. `tenant`) en in `type` de handeling (`uninstall`).

## Datamodel (aanvullingen)
- **AddOn**: id, naam, omschrijving (optioneel), aangemaakt en gewijzigd op.
- **AddOnApp**: addOnId en appId (samen uniek), en een momentopname van de naam en uitgever van de app, zodat de catalogus leesbaar blijft ook als geen enkele omgeving de app nog heeft. Verdwijnt mee met de add-on.
- **BulkRun**: geen nieuwe kolommen. De bulkactie gebruikt de bestaande actie `app_update`, met parameters `{ scope: "all" | "addOn", addOnId, addOnName, useUpdateWindow }`. De bestaande runs per omgeving houden hun parameters.
- **BulkRunItem**: geen nieuwe kolommen. Eén item per app per omgeving, met van- en naar-versie, operatie-ID en status, zoals bij de app-updates per omgeving.

## Rechten en veiligheid
- Alles blijft gedelegeerd, met het token van de ingelogde gebruiker. Nodig zijn de GDAP-rol Dynamics 365 Business Central Administrator en, in de omgeving, mogelijk de permissieset EXTEND. MGT. - ADMIN. Een fout op rechten wordt per omgeving getoond.
- **Veilige standaard**:
  - in het updatevenster;
  - afhankelijkheden mee bijwerken;
  - geen previewversies;
  - maximaal 100 omgevingen per run;
  - een schrijfactie wordt niet herhaald na een time-out of serverfout.
- **Volgorde binnen een omgeving**: de apps gaan na elkaar, afhankelijkheden eerst. Omgevingen worden parallel verwerkt in kleine pakketjes, zodat elke aanvraag kort blijft.
- **Catalogus beheren**: iedereen die kan aanmelden, zoals bij de acties. Het verandert niets in BC, alleen in de cockpit.

## Voorgestelde volgorde
1. Add-on-catalogus: datamodel en beheerpagina `/add-ons`. Aanmaken, apps kiezen uit de gekende apps, afhankelijkheden opzoeken, wijzigen en verwijderen.
2. Add-on-overzicht per add-on (wie, welke versie, update beschikbaar), en de filters "Add-on" en "Add-on met update" in de omgevingenlijst.
3. Bulkactie "App-updates uitvoeren": voorvertoning, bevestiging, uitvoeren in pakketjes, run-historiek, opnieuw proberen en verder uitvoeren.
4. Statusopvolging in bulk: "Status vernieuwen" op de detailpagina van een run, en de stand per omgeving (aangevraagd, gelukt, mislukt).

Na elke stap: kort samenvatten wat er gebouwd is en wat getest moet worden.

## Klaar wanneer
- Je legt vast welke apps bij bv. Continia Document Capture horen.
- Je ziet welke klanten die add-on hebben, op welke versie, en waar een update klaarstaat.
- Je filtert die omgevingen, selecteert ze en werkt de add-on in één keer bij, in het updatevenster van elke omgeving.
- In de run-historiek volg je per omgeving en per app op of de update gelukt is, en mislukte omgevingen probeer je opnieuw.

## Te beslissen
- **Catalogus vullen**: zelf beheren in de cockpit, door apps te kiezen uit wat de omgevingen al bevatten (voorstel). Het alternatief is een vaste lijst in de code, maar dan vraagt elke wijziging een deploy.
- **Alleen apps van een add-on, of ook één losse app in bulk**: voorstel is "alle updates" of "één add-on". Wil je één app bijwerken, dan maak je er een add-on van met één app.
