/**
 * Windows time zone IDs (as BC returns them in the update window settings) mapped to an
 * IANA zone with the same rules, after the Unicode CLDR "windowsZones" table (territory
 * "001"). Only common zones; an unknown ID returns null and the caller decides.
 */
const WINDOWS_TO_IANA: Record<string, string> = {
  UTC: "UTC",
  "Coordinated Universal Time": "UTC",
  "GMT Standard Time": "Europe/London",
  "Greenwich Standard Time": "Atlantic/Reykjavik",
  "W. Europe Standard Time": "Europe/Berlin",
  "Romance Standard Time": "Europe/Paris",
  "Central Europe Standard Time": "Europe/Budapest",
  "Central European Standard Time": "Europe/Warsaw",
  "E. Europe Standard Time": "Europe/Chisinau",
  "FLE Standard Time": "Europe/Kiev",
  "GTB Standard Time": "Europe/Bucharest",
  "Turkey Standard Time": "Europe/Istanbul",
  "Russian Standard Time": "Europe/Moscow",
  "Eastern Standard Time": "America/New_York",
  "Central Standard Time": "America/Chicago",
  "Mountain Standard Time": "America/Denver",
  "Pacific Standard Time": "America/Los_Angeles",
};

export function windowsToIana(timeZoneId: string | null | undefined): string | null {
  if (!timeZoneId) return null;
  return WINDOWS_TO_IANA[timeZoneId.trim()] ?? null;
}
