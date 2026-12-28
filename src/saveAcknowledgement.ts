import type { Snapshot, SaveResult } from './backend';
import { overlayChanges } from './saveRecovery';

export function mergeRegisterRefresh(
  current: Snapshot | undefined,
  result: {
    baseRevision: number;
    revision: number;
    registerDelta: Pick<Snapshot['state'], 'attendance' | 'conduct' | 'logs'>;
  },
): Snapshot | undefined {
  const { attendance, conduct, logs } = result.registerDelta;
  if (
    !current ||
    current.revision !== result.baseRevision ||
    !Number.isSafeInteger(result.revision) ||
    result.revision <= current.revision ||
    !attendance ||
    !conduct ||
    !Array.isArray(logs)
  )
    return;
  return {
    revision: result.revision,
    state: {
      ...current.state,
      attendance: { ...current.state.attendance, ...attendance },
      conduct: { ...current.state.conduct, ...conduct },
      logs,
    },
  };
}
// Never label a partial snapshot with a newer revision if other changes were missed.
export function mergeSaveResult(current: Snapshot, result: SaveResult): Snapshot {
  // A delayed attendance confirmation must not undo a newer class register.
  if (current.revision > result.revision) return current;
  if ('state' in result) return result;
  return {
    state: overlayChanges(current.state, result.changes),
    revision: current.revision === result.baseRevision ? result.revision : current.revision,
  };
}
