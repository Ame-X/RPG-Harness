import type { ComposedState } from "@rpg-harness/engine";
import type { BacklogEntry } from "@rpg-harness/frontend-core";

// Browser twin of packages/cli/src/session.ts. The CLI persists one
// state.json per session under the game's .rpg-harness dir; in the
// browser there's no fs, so each game gets a single autosave slot in
// localStorage. ComposedState is plain JSON (engine invariant), so it
// round-trips through stringify/parse without loss — the same property
// that lets the CLI write state.json.
//
// Key namespace is per-game so one bundle's many games keep independent
// saves: rpgh:save:<gameId>. Backlog is a screen-model concern (not
// engine state) and lives next door at rpgh:backlog:<gameId>.

const PREFIX = "rpgh:save:";
const BACKLOG_PREFIX = "rpgh:backlog:";

function key(gameId: string): string {
  return PREFIX + gameId;
}

function backlogKey(gameId: string): string {
  return BACKLOG_PREFIX + gameId;
}

export function loadState(gameId: string): ComposedState | null {
  try {
    const raw = localStorage.getItem(key(gameId));
    if (raw === null) return null;
    return JSON.parse(raw) as ComposedState;
  } catch {
    // Corrupt or unparseable save → treat as no save rather than
    // wedging the player on a broken slot.
    return null;
  }
}

export function saveState(gameId: string, state: ComposedState): void {
  try {
    localStorage.setItem(key(gameId), JSON.stringify(state));
  } catch {
    // Quota exceeded / storage disabled (private mode). Saves are
    // best-effort; play continues in-memory either way.
  }
}

export function loadBacklog(gameId: string): BacklogEntry[] {
  try {
    const raw = localStorage.getItem(backlogKey(gameId));
    if (raw === null) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BacklogEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveBacklog(gameId: string, backlog: BacklogEntry[]): void {
  try {
    localStorage.setItem(backlogKey(gameId), JSON.stringify(backlog));
  } catch {
    // best-effort, same as saveState
  }
}

export function clearState(gameId: string): void {
  try {
    localStorage.removeItem(key(gameId));
    localStorage.removeItem(backlogKey(gameId));
  } catch {
    // ignore
  }
}

export function hasSave(gameId: string): boolean {
  try {
    return localStorage.getItem(key(gameId)) !== null;
  } catch {
    return false;
  }
}
