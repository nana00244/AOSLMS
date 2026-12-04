import { describe, expect, it } from 'vitest';
import { shouldPollWorkspace } from './workspaceRefresh';

describe('workspace recovery polling', () => {
  it('reduces healthy idle polling from 60 to 12 reads per client-hour', () => {
    for (const [connected, expected] of [
      [true, 12],
      [false, 60],
    ] as const) {
      let reads = 0;
      let lastRefresh = 0;
      for (let now = 60_000; now <= 3_600_000; now += 60_000) {
        if (shouldPollWorkspace(now, lastRefresh, connected, false, true, true)) {
          reads++;
          lastRefresh = now;
        }
      }
      expect(reads).toBe(expected);
    }
  });

  it('keeps pending-save recovery prompt even with a healthy channel', () => {
    expect(shouldPollWorkspace(60_000, 59_000, true, true, true, true)).toBe(true);
  });

  it('does not issue background or offline reads', () => {
    expect(shouldPollWorkspace(600_000, 0, false, true, false, true)).toBe(false);
    expect(shouldPollWorkspace(600_000, 0, false, true, true, false)).toBe(false);
  });
});
