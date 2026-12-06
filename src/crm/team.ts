/*
 * Ki van most bent a CRM-ben (backendes módban).
 *
 * Amíg a CRM nyitva van és látható, percenként lekéri a csapatot
 * (GET /crm-api/team/); ez egyben jelzi a szervernek, hogy mi is bent
 * vagyunk. Rejtett lapon szünetel, így aki elment, kb. két perc múlva
 * már nem látszik bent. Böngészős módban nincs csapat (üres lista).
 */
import { useEffect, useSyncExternalStore } from "react";
import { getApiClient, type TeamMember } from "./remote";

export const TEAM_POLL_MS = 60_000;

let members: TeamMember[] = [];
const listeners = new Set<() => void>();

function set(next: TeamMember[]) {
  members = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A csapat tagjai (és hogy bent vannak-e). */
export function useTeam(): TeamMember[] {
  return useSyncExternalStore(
    subscribe,
    () => members,
    () => members
  );
}

/** Rajtam kívül kik vannak most bent. */
export const othersOnline = (team: TeamMember[]) => team.filter((m) => m.online && !m.me);

/** A csapat frissítése percenként, amíg a lap látható (az AppShell indítja). */
export function useTeamPresence(enabled: boolean) {
  useEffect(() => {
    const client = getApiClient();
    if (!enabled || !client) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const refresh = () => {
      client
        .team()
        .then(set)
        .catch(() => {});
    };
    const start = () => {
      if (timer || document.visibilityState !== "visible") return;
      refresh();
      timer = setInterval(refresh, TEAM_POLL_MS);
    };
    const stop = () => {
      clearInterval(timer);
      timer = undefined;
    };
    const onVisibility = () => (document.visibilityState === "visible" ? start() : stop());
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled]);
}
