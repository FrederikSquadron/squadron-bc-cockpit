import "server-only";
import { formatUpdateWindow, validateUpdateWindow, type WindowInput } from "@/lib/update-window";
import { withDelegatedTokens } from "@/server/auth/tokens";
import type { CurrentUser } from "@/server/auth/session";
import {
  listUpdateTimeZones,
  setEnvironmentUpdateWindow,
  type TimeZoneOption,
} from "@/server/bc-admin/updates";
import { db } from "@/server/db/client";
import { bulkRunItems } from "@/server/db/schema";
import { describeSyncError, toSyncFailure } from "@/server/environments/errors";
import { actionErrorMessage } from "./outcome";
import {
  completeRun,
  createRun,
  failItem,
  loadEnvironments,
  refusal,
  saveItem,
  snapshot,
  type ItemResult,
} from "./service";

/** The list is the same for every tenant and rarely changes: keep it a day per instance. */
const TIME_ZONE_CACHE_MS = 24 * 60 * 60 * 1000;
let timeZoneCache: { zones: TimeZoneOption[]; fetchedAt: number } | null = null;

export type TimeZoneList =
  | { ok: true; zones: TimeZoneOption[] }
  | { ok: false; message: string };

/** Time zones BC accepts for an update window, asked in the environment's tenant. */
export async function listTimeZones(environmentId: string, now: number): Promise<TimeZoneList> {
  if (timeZoneCache && now - timeZoneCache.fetchedAt < TIME_ZONE_CACHE_MS) {
    return { ok: true, zones: timeZoneCache.zones };
  }
  const env = (await loadEnvironments([environmentId])).get(environmentId);
  if (!env) return { ok: false, message: "Omgeving niet gevonden." };
  try {
    const zones = await withDelegatedTokens((getToken) =>
      listUpdateTimeZones(env.entraTenantId, getToken),
    );
    if (zones.length > 0) timeZoneCache = { zones, fetchedAt: now };
    return { ok: true, zones };
  } catch (error) {
    const failure = toSyncFailure(error);
    return {
      ok: false,
      message: `De tijdzones konden niet opgehaald worden. ${describeSyncError(failure.code).summary} (${failure.code})`,
    };
  }
}

/** Sets the update window of one environment, as a run of one item. */
export async function setUpdateWindow(
  user: CurrentUser,
  input: WindowInput & { environmentId: string; confirmProduction: boolean },
): Promise<ItemResult | { status: "refused"; message: string }> {
  const env = (await loadEnvironments([input.environmentId])).get(input.environmentId);
  const refused = refusal(env, input.confirmProduction);
  if (refused || !env) return { status: "refused", message: refused ?? "Omgeving niet gevonden." };
  const window = { start: input.start, end: input.end, timeZoneId: input.timeZoneId.trim() };
  const invalid = validateUpdateWindow(window);
  if (invalid) return { status: "refused", message: invalid };
  if (
    env.updateWindowStart === window.start &&
    env.updateWindowEnd === window.end &&
    env.updateWindowTimeZone === window.timeZoneId
  ) {
    return { status: "refused", message: "Het updatevenster is al zo ingesteld." };
  }

  const runId = await createRun(user, "update_window_set", window);
  const [item] = await db()
    .insert(bulkRunItems)
    .values({
      runId,
      ...snapshot(env),
      fromWindow: formatUpdateWindow(
        env.updateWindowStart,
        env.updateWindowEnd,
        env.updateWindowTimeZone,
      ),
      targetWindow: formatUpdateWindow(window.start, window.end, window.timeZoneId),
      status: "processing",
    })
    .returning({ id: bulkRunItems.id });

  let result: ItemResult;
  try {
    await withDelegatedTokens((getToken) =>
      setEnvironmentUpdateWindow(env.entraTenantId, env.name, window, getToken),
    );
    await saveItem(item.id, { status: "succeeded" });
    result = {
      id: item.id,
      label: env.name,
      status: "succeeded",
      message: `Updatevenster ingesteld op ${formatUpdateWindow(window.start, window.end, window.timeZoneId)}.`,
    };
  } catch (error) {
    const failure = toSyncFailure(error);
    await failItem(item.id, failure);
    result = { id: item.id, label: env.name, status: "failed", message: actionErrorMessage(failure) };
  }
  await completeRun(runId);
  return result;
}
