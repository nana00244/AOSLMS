/** Realtime supplies edits promptly; polling is only a bounded recovery path. */
export const WORKSPACE_POLL_MS = 60_000;
export const WORKSPACE_CONNECTED_CHECK_MS = 5 * 60_000;

export function shouldPollWorkspace(
  now: number,
  lastRefresh: number,
  connected: boolean,
  pending: boolean,
  visible: boolean,
  online: boolean,
) {
  return (
    visible &&
    online &&
    (pending || now - lastRefresh >= (connected ? WORKSPACE_CONNECTED_CHECK_MS : WORKSPACE_POLL_MS))
  );
}
