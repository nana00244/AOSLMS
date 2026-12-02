import { expect, type Page } from '@playwright/test';
import { seed, type State, type Role } from '../../src/data';
import { applyChanges, projectWorkspace } from '../../src/backendAccess';
import { workspaceSchema } from '../../src/validation';

export async function mockWorkspace(
  page: Page,
  initial: State = seed(),
  initialRole: Role = 'Administrator',
) {
  let state = workspaceSchema.parse(structuredClone(initial)) as State;
  let role = initialRole;
  let revision = 1;
  let saves = 0;
  const receipts = new Set<string>();
  const actor = () => state.users.find((u) => u.role === role)!;
  const session = () => ({
    access_token: 'test-token',
    refresh_token: 'test-refresh',
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: 'bearer',
    user: { id: actor().id, email: actor().email, aud: 'authenticated', role: 'authenticated' },
  });
  await page.routeWebSocket('**', (socket) => socket.close());
  await page.addInitScript((value) => {
    const key = 'sb-itqfnzqksuacbeemrqok-auth-token';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
  }, session());
  await page.route('https://*.supabase.co/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/auth/v1/user')) return route.fulfill({ json: session().user });
    if (!url.includes('/functions/v1/workspace')) return route.fulfill({ json: {} });
    const body = route.request().postDataJSON();
    if (body.action !== 'load') {
      expect(['save', 'save-batch', 'save-pending']).toContain(body.action);
      for (const save of body.saves || [body]) {
        if (save.operationId && receipts.has(save.operationId)) continue;
        state = workspaceSchema.parse(applyChanges(state, actor(), save.changes)) as State;
        if (save.operationId) receipts.add(save.operationId);
        saves++;
      }
      revision++;
    }
    return route.fulfill({ json: { state: projectWorkspace(state, actor()), revision } });
  });
  return {
    state: () => state,
    saves: () => saves,
    replace: (next: State) => {
      state = workspaceSchema.parse(structuredClone(next)) as State;
      revision++;
    },
    async login(nextRole: Role = role) {
      role = nextRole;
      await page.goto('/');
      await page.evaluate((value) => {
        localStorage.removeItem('sb-itqfnzqksuacbeemrqok-auth-token-offline-disabled');
        localStorage.setItem('sb-itqfnzqksuacbeemrqok-auth-token', JSON.stringify(value));
      }, session());
      await page.reload();
      await expect(page.locator('.sidebar')).toBeAttached();
    },
  };
}
