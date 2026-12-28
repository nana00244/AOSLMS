import { workspaceSchema } from './validation';
import { requireCurrentCycle, protectAcademicYear } from './academicYear';
import { workspaceExport } from './workspaceBackup';
import { mergeSaveResult } from './saveAcknowledgement';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { type State, type Role, type User } from './data';
import { assignedClassIdsForTeacher } from './services/teacherService';
import { authStorageKey, supabase, retainedAccountId, offlineAccessDisabledKey } from './supabase';
import { forgetCachedHub } from './learningHub/offlineHub';
import { loginIdentifier, campusEmail } from './accountRules';
import { campusId } from './supabase';
import { schoolKey, primarySchool, defaultCrest } from './currentSchool';
import { matchesSchool } from './schoolScope';
import { lockOffline } from './groups/offline';
import { emptyState } from './emptyState';
import { MfaSecurity } from './components/MfaSecurity';
import { retainedAssuranceLevel } from './supabase';
import {
  loadWorkspace,
  commitPendingSave,
  commitPendingSaves,
  invokeBackend,
  isAccessDenied,
  isMfaRequired,
  BackendError,
  type Snapshot,
  type SaveResult,
} from './backend';
import { parsePendingRecovery, type RecoveryRow } from './pendingRecovery';
import { pendingSaveBatch } from './saveBatch';
import { shouldPollWorkspace, WORKSPACE_POLL_MS } from './workspaceRefresh';
import { changesBetween } from './backendAccess';
import type { Change } from './backendAccess';
import { migrateSchoolWebsiteImage } from './schoolWebsiteAssets';
import { applyScoreImport, type ScoreImportRequest } from './scoreImport';
import { overlayChanges, mergeSavedValue, recordValue } from './saveRecovery';
import {
  readPendingSaves,
  retainSave,
  retainRecoveredSaves,
  readWorkspaceSnapshot,
  checkpointWorkspace,
  forgetWorkspaceSnapshot,
  type PendingSave,
} from './pendingSaves';
export function validateState(value: unknown): value is State {
  return workspaceSchema.safeParse(value).success;
}
async function migratePendingWebsiteSave(save: PendingSave): Promise<PendingSave> {
  let changed = false;
  const changes: Change[] = [];
  for (const change of save.changes) {
    if (change.collection !== 'settings' || !change.after?.publicSite?.pages) {
      changes.push(change);
      continue;
    }
    const site = structuredClone(change.after.publicSite);
    const migrate = async (value: unknown): Promise<unknown> => {
      if (typeof value === 'string' && value.startsWith('data:image/')) {
        changed = true;
        return migrateSchoolWebsiteImage(value);
      }
      if (Array.isArray(value)) return Promise.all(value.map(migrate));
      if (value && typeof value === 'object') {
        return Object.fromEntries(
          await Promise.all(
            Object.entries(value).map(async ([key, entry]) => [key, await migrate(entry)]),
          ),
        );
      }
      return value;
    };
    const migrated = (await migrate(site)) as Record<string, any>;
    for (const page of Object.values(migrated.pages || {}) as any[]) {
      page.image ??= '';
      for (const section of page.blocks || []) {
        section.image ??= '';
        section.items ??= [];
        for (const entry of section.items) {
          if (!entry.icon) {
            entry.icon = 'graduation';
            changed = true;
          }
          entry.image ??= '';
        }
      }
    }
    if (changed || JSON.stringify(migrated) !== JSON.stringify(site)) {
      changes.push({ ...change, after: { ...change.after, publicSite: migrated } });
      changed = true;
    } else changes.push(change);
  }
  return changed ? { ...save, changes } : save;
}
export type Theme = 'light' | 'dark';
interface Store {
  data: State;
  role: Role | null;
  setRole: (r: Role | null) => void;
  update: (fn: (s: State) => State, action?: string) => Promise<boolean>;
  importScores: (request: ScoreImportRequest) => Promise<boolean>;
  notify: (message: string) => void;
  toast: string;
  storageError: string;
  allowedClasses: string[];
  me: string;
  ownId: string;
  user: User | undefined;
  authLoading: boolean;
  signIn: (identifier: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  pendingCount: number;
  workspaceRevision: number | undefined;
  connected: boolean;
  workspaceCached: boolean;
  cacheError: string;
  retrySaves: () => Promise<void>;
  recoverPendingEntries: (
    saves: PendingSave[],
  ) => Promise<{ added: number; remaining: number; rows: RecoveryRow[] }>;
  theme: Theme;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
}
const Context = createContext<Store>(null!);
function syncStaffChanges(profile: { id: string; role: string }) {
  void import('./recovery/offline')
    .then(({ syncRecovery }) => syncRecovery(profile))
    .catch(() => {});
  void import('./learnerProfile/api')
    .then(({ syncFamily }) => syncFamily(profile.id))
    .catch(() => {});
  void import('./interventions/reviewSync')
    .then(({ syncReviews }) => syncReviews({ owner: profile.id, role: profile.role }))
    .catch(() => {});
}
export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<State>(emptyState);
  const dataRef = useRef(data);
  const snapshot = useRef<Snapshot | null>(null);
  const owner = useRef('');
  const busy = useRef(false);
  const syncing = useRef<Promise<void> | null>(null);
  const lastRefresh = useRef(0);
  const generation = useRef(0);
  const refreshing = useRef<Promise<void> | null>(null);
  const refreshAgain = useRef<number | undefined>(undefined);
  const serial = useRef<Promise<unknown>>(Promise.resolve());
  const pendingRef = useRef<PendingSave[]>([]);
  const writing = useRef(0);
  const [saving, setSaving] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncingNow, setSyncingNow] = useState(false);
  const [pendingExpanded, setPendingExpanded] = useState(false);
  const [pendingHidden, setPendingHidden] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [role, setRoleState] = useState<Role | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authProfile, setAuthProfile] = useState<User | undefined>();
  const [mfaRequired, setMfaRequired] = useState(false);
  const mfaLocked = useRef(false);
  const [toast, setToast] = useState('');
  const [storageError, setStorageError] = useState('');
  const [connected, setConnected] = useState(navigator.onLine);
  const [workspaceCached, setWorkspaceCached] = useState(false);
  const [cacheError, setCacheError] = useState('');
  const signingOut = useRef(false);
  const signingIn = useRef(false);
  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = localStorage.getItem(campusId ? schoolKey('aos-theme') : 'aos-theme');
    return stored === 'light' || stored === 'dark'
      ? stored
      : window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
  });
  useEffect(() => {
    localStorage.setItem(campusId ? schoolKey('aos-theme') : 'aos-theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);
  useEffect(() => {
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (favicon && primarySchool) favicon.href = data.settings.crest || defaultCrest;
  }, [data.settings.crest]);
  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? '' : current)), 4500);
  }
  function show(result: Snapshot, pending: PendingSave[]) {
    snapshot.current = result;
    pendingRef.current = pending;
    setPendingCount(pending.length);
    if (pending[0]?.conflict) setStorageError(pending[0].conflict);
    else if (!pending.length) setStorageError('');
    const visible = pending.reduce(
      (state, save) =>
        save.academicCycleId === result.state.settings.academicCycleId
          ? overlayChanges(state, save.changes)
          : state,
      result.state,
    );
    dataRef.current = visible;
    setData(visible);
    const profile = result.state.users.find((u) => u.id === owner.current);
    setAuthProfile(profile);
    setRoleState(profile?.role || null);
  }
  async function remember(result: Snapshot, userId: string, ids: string[] = []) {
    await checkpointWorkspace({ ...result, owner: userId, savedAt: new Date().toISOString() }, ids);
    if (ids.length) window.dispatchEvent(new Event('aos-workspace-synced'));
    if (owner.current === userId) {
      setWorkspaceCached(true);
      setCacheError('');
    }
  }
  function clearWorkspace() {
    mfaLocked.current = false;
    setMfaRequired(false);
    generation.current++;
    refreshing.current = null;
    refreshAgain.current = undefined;
    owner.current = '';
    snapshot.current = null;
    dataRef.current = emptyState();
    setData(dataRef.current);
    pendingRef.current = [];
    setPendingCount(0);
    setPendingExpanded(false);
    setPendingHidden(false);
    setSyncingNow(false);
    setAuthProfile(undefined);
    setRoleState(null);
    setWorkspaceCached(false);
    setCacheError('');
    setAuthLoading(false);
  }
  async function denyAccess(userId: string, expectedGeneration: number) {
    if (owner.current !== userId || generation.current !== expectedGeneration) return;
    clearWorkspace();
    setStorageError('Sign in online to verify access. Pending entries remain on this device.');
    await Promise.all([forgetWorkspaceSnapshot(userId), forgetCachedHub(userId)]);
  }
  function requireAuthenticator() {
    if (!owner.current) return;
    generation.current++;
    mfaLocked.current = true;
    setMfaRequired(true);
    snapshot.current = null;
    dataRef.current = emptyState();
    setData(dataRef.current);
    setAuthProfile(undefined);
    setRoleState(null);
    setPendingCount(0);
    setAuthLoading(false);
  }
  async function completeMfa() {
    mfaLocked.current = false;
    // Wait for an earlier denied load to finish before requesting a fresh snapshot.
    await refreshing.current?.catch(() => {});
    await refresh();
    if (mfaLocked.current) throw Error('Authenticator verification is still required.');
    setMfaRequired(false);
    await retrySaves();
  }
  async function refresh(minimumRevision?: number) {
    if (!supabase || !owner.current) return;
    if (syncing.current) await syncing.current;
    if (!owner.current) return;
    // A save response already includes its resulting snapshot. Its realtime event
    // can arrive before the response, so check only after the save has finished.
    if (
      minimumRevision !== undefined &&
      snapshot.current &&
      minimumRevision <= snapshot.current.revision
    )
      return;
    if (refreshing.current) {
      // Concurrent focus, polling and manual reads share the pending request.
      // A versioned invalidation only needs another read if this response misses it.
      if (minimumRevision !== undefined)
        refreshAgain.current = Math.max(refreshAgain.current ?? minimumRevision, minimumRevision);
      return refreshing.current;
    }
    const current = generation.current,
      userId = owner.current;
    const task = (async () => {
      let result: Snapshot | { unchanged: true; revision: number };
      let offlineFallback = false;
      try {
        if (!navigator.onLine) {
          offlineFallback = true;
          if (snapshot.current) result = snapshot.current;
          else {
            const cached = await readWorkspaceSnapshot(userId);
            if (!cached)
              throw Error('This account has no saved offline workspace on this device yet.');
            result = { state: cached.state, revision: cached.revision };
          }
        } else {
          const previous = snapshot.current;
          const admin = previous?.state.users.some(
            (u) => u.id === userId && u.active && u.role === 'Administrator',
          );
          result = await loadWorkspace(
            previous?.revision,
            admin && previous ? previous : undefined,
          );
        }
      } catch (error) {
        if (isMfaRequired(error)) throw error;
        if (isAccessDenied(error)) {
          await denyAccess(userId, current);
          throw error;
        }
        if (error instanceof BackendError && error.status < 500) throw error;
        if (snapshot.current) throw error;
        const cached = await readWorkspaceSnapshot(userId);
        if (!cached) throw error;
        result = { state: cached.state, revision: cached.revision };
        offlineFallback = true;
      }
      let pending = await readPendingSaves(userId);
      if (
        offlineFallback &&
        !('unchanged' in result) &&
        result.state.users.some((u) => u.id === userId && u.role === 'Administrator') &&
        retainedAssuranceLevel() !== 'aal2'
      ) {
        requireAuthenticator();
        throw Error('Connect and verify your authenticator before opening administrator records.');
      }
      if (
        current !== generation.current ||
        busy.current ||
        (snapshot.current && result.revision < snapshot.current.revision)
      )
        return;
      if (!offlineFallback && !('unchanged' in result)) {
        try {
          await remember(result, userId);
        } catch {
          setCacheError(
            'Offline copy could not be saved. Free device storage before going offline.',
          );
        }
        if (current !== generation.current || busy.current) return;
        pending = await readPendingSaves(userId);
        if (current !== generation.current || busy.current) return;
      } else if (offlineFallback) setWorkspaceCached(true);
      if (!('unchanged' in result)) show(result, pending);
      else if (snapshot.current) show(snapshot.current, pending);
      if (!offlineFallback) lastRefresh.current = Date.now();
      if (offlineFallback)
        setStorageError(
          'Offline mode: showing this account’s last saved workspace. Changes will sync when connection returns.',
        );
      else if (!pending.length) setStorageError('');
    })();
    refreshing.current = task;
    try {
      await task;
    } finally {
      if (refreshing.current === task) {
        refreshing.current = null;
        if (refreshAgain.current !== undefined) {
          const revision = refreshAgain.current;
          refreshAgain.current = undefined;
          void refresh(revision).catch(() => {});
        }
      }
    }
  }
  async function syncQueue() {
    if (!owner.current || !supabase || !navigator.onLine || mfaLocked.current) return;
    if (syncing.current) return syncing.current;
    const userId = owner.current,
      current = generation.current;
    const execute = async () => {
      if (busy.current || current !== generation.current) return;
      busy.current = true;
      try {
        let pending = await readPendingSaves(userId);
        while (pending.length && current === generation.current) {
          let save = pending[0];
          if (save.conflict) {
            if (snapshot.current) show(snapshot.current, pending);
            return; // A human decision is required; polling cannot resolve this.
          }
          setSyncingNow(true);
          setStorageError('');
          save = await migratePendingWebsiteSave(save);
          await retainSave(save);
          pending[0] = save;
          let batch = pendingSaveBatch(pending);
          let result: SaveResult | undefined;
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              result = await (batch.length > 1
                ? commitPendingSaves(batch)
                : commitPendingSave(save));
              break;
            } catch (error) {
              // Isolate failures without dropping any operation IDs. A batch may
              // have committed before its response was lost; receipts make retry safe.
              if (batch.length > 1) {
                batch = [save];
                continue;
              }
              const message = error instanceof Error ? error.message : String(error);
              // Only the transactional compare-and-swap race is retryable immediately.
              if (
                message.startsWith('Conflict:') &&
                !message.includes('Conflict: records changed')
              ) {
                await retainSave({ ...save, conflict: message });
                pending = await readPendingSaves(userId);
                if (current === generation.current && snapshot.current) {
                  show(snapshot.current, pending);
                  setPendingExpanded(true);
                  setPendingHidden(false);
                }
              }
              if (attempt === 2 || !message.includes('Conflict: records changed')) throw error;
            }
          }
          if (!result || current !== generation.current) return;
          let merged =
            'state' in result
              ? result
              : snapshot.current
                ? mergeSaveResult(snapshot.current, result)
                : undefined;
          if (!merged) throw Error('Reload the workspace to finish confirming this save');
          if (merged.revision < result.revision) {
            // An acknowledgement cannot fill revisions this tab never saw. Do
            // not retire its operation until a complete confirmed copy is durable.
            const complete = await loadWorkspace();
            if (complete.revision < result.revision)
              throw Error(
                'Waiting for the complete confirmed workspace. Your entry remains retained.',
              );
            merged = complete;
            if (current !== generation.current || userId !== owner.current) return;
          }
          await remember(
            merged,
            userId,
            batch.map((committed) => committed.id),
          );
          pending = await readPendingSaves(userId);
          if (current !== generation.current || userId !== owner.current) return;
          show(merged, pending);
          lastRefresh.current = Date.now();
        }
        if (current === generation.current) setStorageError('');
      } catch (error) {
        if (isAccessDenied(error)) await denyAccess(userId, current);
        if (current === generation.current)
          setStorageError(
            `Not synced: ${error instanceof Error ? error.message : 'Connection failed'}. Your pending entries are retained on this device.`,
          );
      } finally {
        busy.current = false;
        if (current === generation.current) setSyncingNow(false);
      }
    };
    const task = (async () => {
      if (navigator.locks) await navigator.locks.request(`aos-save-${userId}`, execute);
      else await execute();
    })();
    syncing.current = task;
    try {
      await task;
    } finally {
      if (syncing.current === task) syncing.current = null;
    }
  }
  async function retrySaves() {
    if (!navigator.onLine) return;
    if (pendingRef.current[0]?.conflict) await refresh();
    else if (pendingRef.current.length) {
      await syncQueue();
      await refresh();
    } else await refresh();
  }
  async function recoverPendingEntries(input: PendingSave[]) {
    const userId = owner.current,
      current = generation.current;
    if (!userId) throw Error('Sign in before recovering entries.');
    const saves = parsePendingRecovery(JSON.stringify(input), userId);
    if (syncing.current) await syncing.current;
    const checked = (await invokeBackend('workspace', { action: 'preview-recovery', saves })) as {
      rows: RecoveryRow[];
    };
    if (owner.current !== userId || generation.current !== current)
      throw Error('Account changed. Preview the file again.');
    const ready = new Set(
      checked.rows.filter((row) => row.status === 'ready').map((row) => row.id),
    );
    const added = await retainRecoveredSaves(
      saves
        .filter((save) => ready.has(save.id))
        .map((save) => {
          const { conflict: _conflict, ...entry } = save;
          return entry;
        }),
    );
    if (owner.current !== userId || generation.current !== current)
      throw Error(
        'Recovered entries are retained for the original account. Sign in again to sync.',
      );
    const pending = await readPendingSaves(userId);
    if (snapshot.current) show(snapshot.current, pending);
    setPendingHidden(false);
    setPendingExpanded(true);
    await syncQueue();
    return { added, remaining: (await readPendingSaves(userId)).length, rows: checked.rows };
  }
  async function resolveConflict(keepLocal = true) {
    if (!storageError.includes('Conflict:') || !owner.current) return;
    if (
      !window.confirm(
        keepLocal
          ? 'Keep your changed fields from the oldest pending save instead of the conflicting database values? Other fields will be preserved.'
          : 'Discard only your oldest pending save and use the current database values? Download pending entries first if you want a copy. Later pending saves will be retained.',
      )
    )
      return;
    setResolving(true);
    try {
      if (syncing.current) await syncing.current;
      const current = generation.current;
      const userId = owner.current;
      const result = await loadWorkspace();
      const first = (await readPendingSaves(owner.current))[0];
      if (!first || current !== generation.current || userId !== owner.current) return;
      if (!keepLocal) {
        await remember(result, userId, [first.id]);
      } else {
        if (first.academicCycleId !== result.state.settings.academicCycleId) {
          notify(
            'An archived year cannot be edited. Download these entries before discarding them.',
          );
          return;
        }
        const changes = first.changes.map((change) => {
          const before = recordValue(result.state, change);
          return {
            ...change,
            before,
            after: mergeSavedValue(
              change.before,
              change.after,
              before,
              `${change.collection}/${change.id}`,
              true,
            ),
          };
        });
        await retainSave(
          { ...first, changes, conflict: undefined },
          {
            ...result,
            owner: userId,
            savedAt: new Date().toISOString(),
          },
        );
      }
      const pending = await readPendingSaves(userId);
      if (current !== generation.current) return;
      show(result, pending);
      setStorageError('');
      await retrySaves();
    } finally {
      setResolving(false);
    }
  }
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      setStorageError('Supabase is not configured. Saving is unavailable.');
      return;
    }
    let active = true;
    window.addEventListener('aos-mfa-required', requireAuthenticator);
    // Auth token refresh can wait for the network. An existing local session may
    // reopen only its own previously authorized snapshot, including after expiry.
    const restoreOffline = async () => {
      const userId = retainedAccountId();
      const current = generation.current;
      if (!userId || signingOut.current) {
        setAuthLoading(false);
        return;
      }
      try {
        const cached = await readWorkspaceSnapshot(userId);
        const pending = await readPendingSaves(userId);
        if (
          !active ||
          current !== generation.current ||
          signingOut.current ||
          retainedAccountId() !== userId
        )
          return;
        if (
          !cached ||
          !validateState(cached.state) ||
          !cached.state.users.some((u) => u.id === userId && u.active)
        ) {
          setStorageError('Connect and sign in once to prepare this account for offline use.');
          setAuthLoading(false);
          return;
        }
        owner.current = userId;
        const cachedProfile = cached.state.users.find((u) => u.id === userId);
        if (
          mfaLocked.current ||
          (cachedProfile?.role === 'Administrator' && retainedAssuranceLevel() !== 'aal2')
        ) {
          requireAuthenticator();
          return;
        }
        show(cached, pending);
        setWorkspaceCached(true);
        setAuthLoading(false);
      } catch {
        if (active && current === generation.current) {
          setStorageError(
            'The offline workspace could not be read. Keep this browser’s data and reconnect to retry.',
          );
          setAuthLoading(false);
        }
      }
    };
    if (!navigator.onLine) void restoreOffline();
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (signingOut.current && session) return;
      if (session && localStorage.getItem(offlineAccessDisabledKey)) {
        if (!signingIn.current) {
          clearWorkspace();
          return;
        }
        localStorage.removeItem(offlineAccessDisabledKey);
      }
      if (session) {
        if (!campusId && session.user.app_metadata?.aos_portal === 'groups-v1') {
          clearWorkspace();
          window.location.hash = '/proprietor';
          return;
        }
        if (!matchesSchool(session.user.app_metadata, campusId)) {
          clearWorkspace();
          setStorageError(
            'This account belongs to another school. Use your school sign-in address.',
          );
          return;
        }
        const changedUser = owner.current !== session.user.id;
        if (changedUser) {
          mfaLocked.current = false;
          setMfaRequired(false);
          generation.current++;
          refreshing.current = null;
          refreshAgain.current = undefined;
          owner.current = session.user.id;
          setAuthLoading(true);
          setStorageError('');
          setSyncingNow(false);
          setPendingHidden(false);
          lastRefresh.current = 0;
          snapshot.current = null;
          dataRef.current = emptyState();
          setData(dataRef.current);
          pendingRef.current = [];
          setPendingCount(0);
          setAuthProfile(undefined);
          setRoleState(null);
          setWorkspaceCached(false);
          setCacheError('');
        }
        if (
          !mfaLocked.current &&
          (changedUser || (!snapshot.current && event !== 'TOKEN_REFRESHED'))
        )
          window.setTimeout(async () => {
            const authGeneration = generation.current;
            if (!active || owner.current !== session.user.id) return;
            try {
              await refresh();
              if (active && authGeneration === generation.current) {
                setAuthLoading(false);
                if (pendingRef.current.length) await syncQueue();
              }
            } catch (error) {
              if (active && authGeneration === generation.current)
                setStorageError(
                  error instanceof Error ? error.message : 'Could not load school records',
                );
            } finally {
              if (active && authGeneration === generation.current) setAuthLoading(false);
            }
          }, 0);
      } else {
        // INITIAL_SESSION can be null solely because refreshing an expired token
        // failed. Auth retains the session on retryable transport failures.
        if (event === 'INITIAL_SESSION' && retainedAccountId() && !signingOut.current) {
          void restoreOffline();
          return;
        }
        const previousOwner = owner.current;
        clearWorkspace();
        setStorageError('');
        if (previousOwner)
          void Promise.all([
            forgetWorkspaceSnapshot(previousOwner),
            forgetCachedHub(previousOwner),
          ]).catch(() => {});
      }
    });
    const connectivity = () => {
      setConnected(navigator.onLine);
      if (navigator.onLine) {
        lastRefresh.current = 0;
        reload();
      } else if (!snapshot.current) void restoreOffline();
    };
    const reload = () => {
      if (
        navigator.onLine &&
        owner.current &&
        document.visibilityState !== 'hidden' &&
        (pendingRef.current.length || Date.now() - lastRefresh.current > 30000)
      ) {
        void retrySaves().catch(() => {});
        const profile = dataRef.current.users.find((u) => u.id === owner.current);
        if (profile?.active && (profile.role === 'Teacher' || profile.role === 'Administrator'))
          syncStaffChanges(profile);
        if (profile?.active && profile.studentId)
          void import('./bece/offline')
            .then(({ syncMocks }) => syncMocks(profile.id, profile.studentId!))
            .catch(() => {});
        if (profile?.studentId)
          void import('./learningHub/api')
            .then(({ syncHubOffline }) => syncHubOffline(profile.id, profile.studentId))
            .catch(() => {});
      }
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (pendingRef.current.length || writing.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('online', connectivity);
    window.addEventListener('offline', connectivity);
    window.addEventListener('focus', reload);
    document.addEventListener('visibilitychange', reload);
    // Retained work retries promptly; clean tabs use the single recovery poll.
    const syncTimer = window.setInterval(() => {
      if (pendingRef.current.length && !pendingRef.current[0]?.conflict) reload();
      else if (navigator.onLine && document.visibilityState !== 'hidden') {
        const profile = dataRef.current.users.find((u) => u.id === owner.current);
        if (profile?.active && (profile.role === 'Teacher' || profile.role === 'Administrator'))
          syncStaffChanges(profile);
        if (profile?.active && profile.studentId)
          void import('./bece/offline')
            .then(({ syncMocks }) => syncMocks(profile.id, profile.studentId!))
            .catch(() => {});
        if (profile?.studentId)
          void import('./learningHub/api')
            .then(({ syncHubOffline }) => syncHubOffline(profile.id, profile.studentId))
            .catch(() => {});
      }
    }, 30000);
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      active = false;
      generation.current++;
      listener.subscription.unsubscribe();
      window.removeEventListener('aos-mfa-required', requireAuthenticator);
      window.removeEventListener('online', connectivity);
      window.removeEventListener('offline', connectivity);
      window.removeEventListener('focus', reload);
      document.removeEventListener('visibilitychange', reload);
      window.clearInterval(syncTimer);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, []);
  useEffect(() => {
    if (!supabase || !authProfile?.id) return;
    let active = true;
    let connected = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let queuedRevision: number | undefined;
    let fullCheck = false;
    const reload = (revision?: number) => {
      if (revision === undefined) fullCheck = true;
      else queuedRevision = Math.max(queuedRevision ?? revision, revision);
      // A sustained edit burst must not postpone the read indefinitely.
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        // Keep hidden-tab invalidations until visibility returns, even if a
        // recent successful read would otherwise suppress the focus check.
        if (!active || document.visibilityState === 'hidden' || !navigator.onLine) return;
        const minimumRevision = fullCheck ? undefined : queuedRevision;
        queuedRevision = undefined;
        fullCheck = false;
        // External edits still arrive promptly; ignore own/duplicate revisions.
        const task = minimumRevision === undefined ? retrySaves() : refresh(minimumRevision);
        void task.catch(() => {});
      }, 250);
    };
    const channel = campusId
      ? null
      : supabase
          .channel(`workspace-revision-${authProfile.id}`)
          .on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'workspace_revisions' },
            (payload) => {
              const revision = payload.new.revision;
              reload(Number.isSafeInteger(revision) && revision >= 0 ? revision : undefined);
            },
          )
          .subscribe((status) => {
            connected = status === 'SUBSCRIBED';
            if (status === 'SUBSCRIBED') reload();
          });
    const resume = () => {
      if (fullCheck || queuedRevision !== undefined) reload(queuedRevision);
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    const interval = setInterval(() => {
      if (
        shouldPollWorkspace(
          Date.now(),
          lastRefresh.current,
          connected,
          pendingRef.current.length > 0 && !pendingRef.current[0]?.conflict,
          document.visibilityState !== 'hidden',
          navigator.onLine,
        )
      )
        reload();
    }, WORKSPACE_POLL_MS);
    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
      if (channel) void supabase?.removeChannel(channel);
    };
  }, [authProfile?.id]);
  const user = authProfile;
  const linkedStudent =
    role === 'Student' ? data.students.find((s) => s.id === user?.studentId) : undefined;
  async function signIn(identifier: string, password: string) {
    if (!supabase) throw new Error('Supabase is not configured');
    if (!navigator.onLine)
      throw new Error(
        'Connect to the internet to sign in. Offline access requires a session already open on this device.',
      );
    signingOut.current = false;
    signingIn.current = true;
    try {
      const result = await supabase.auth.signInWithPassword({
        email: campusId ? campusEmail(campusId, identifier) : loginIdentifier(identifier),
        password,
      });
      if (result.error) throw result.error;
      localStorage.removeItem(offlineAccessDisabledKey);
    } finally {
      signingIn.current = false;
    }
  }
  async function signOut() {
    const unsent = user
      ? await import('./syncInventory')
          .then(async (m) => (await m.inventory(user)).total)
          .catch(() => -1)
      : 0;
    if (pendingRef.current.length || writing.current || unsent !== 0) {
      if (
        !window.confirm(
          'Sign out? Unsynced entries will stay on this device for this account. Sign in again on this browser to review or sync them.',
        )
      )
        return;
    }
    if (!supabase) return;
    // Wait only for local persistence, never for a cloud sync or a conflict.
    await serial.current.catch(() => {});
    const userId = owner.current;
    signingOut.current = true;
    clearWorkspace();
    setStorageError('');
    // Block offline reopening immediately while Auth still retains the token
    // long enough to revoke the online session through its normal sign-out path.
    localStorage.setItem(offlineAccessDisabledKey, 'true');
    if (userId)
      await Promise.all([
        forgetWorkspaceSnapshot(userId),
        forgetCachedHub(userId),
        lockOffline(userId),
      ]).catch(() => {});
    const result = await supabase.auth.signOut({ scope: 'local' });
    if (result.error) notify(result.error.message);
  }
  function update(
    fn: (s: State) => State,
    action?: string,
    scoreRequest?: ScoreImportRequest,
  ): Promise<boolean> {
    writing.current++;
    setSaving(true);
    const currentOwner = owner.current;
    const currentGeneration = generation.current;
    const task = serial.current
      .catch(() => {})
      .then(async () => {
        if (
          !supabase ||
          !snapshot.current ||
          !currentOwner ||
          currentOwner !== owner.current ||
          currentGeneration !== generation.current
        ) {
          notify('Sign in and load school records before saving.');
          return false;
        }
        try {
          requireCurrentCycle(dataRef.current.settings, data.settings);
          const next = fn(dataRef.current);
          protectAcademicYear(dataRef.current.settings, next.settings);
          const changes = changesBetween(dataRef.current, next);
          let id = '';
          if (changes.length) {
            const save: PendingSave = {
              academicCycleId: dataRef.current.settings.academicCycleId,
              id: crypto.randomUUID(),
              owner: currentOwner,
              createdAt: new Date().toISOString(),
              changes,
              event: action,
              scoreRequest,
            };
            await retainSave(save, {
              ...snapshot.current,
              owner: currentOwner,
              savedAt: new Date().toISOString(),
            });
            setWorkspaceCached(true);
            setCacheError('');
            id = save.id;
            const pending = await readPendingSaves(currentOwner);
            if (currentOwner !== owner.current || currentGeneration !== generation.current)
              return false;
            show(snapshot.current!, pending);
          }
          return id;
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Could not retain this save';
          setStorageError(`Not saved: ${message}`);
          notify(`Not saved: ${message}`);
          return false;
        }
      });
    serial.current = task;
    const completion = task.then((id) => {
      if (
        id === false ||
        currentOwner !== owner.current ||
        currentGeneration !== generation.current
      )
        return false;
      // Form success means durable local acceptance. The persistent pending
      // banner separately reports cloud confirmation, including failed retries.
      notify('Saved on this device; waiting to sync.');
      void syncQueue().catch(() => {});
      return true;
    });
    return completion.finally(() => {
      writing.current--;
      if (!writing.current) setSaving(false);
    });
  }
  async function importScores(request: ScoreImportRequest) {
    if (!user) return false;
    const saved = await update(
      (state) => applyScoreImport(state, user, request),
      `Assessment upload: ${request.classId}, ${request.subject}, ${request.sheet.category}, term ${request.sheet.term}`,
      request,
    );
    if (saved)
      notify(
        pendingRef.current.length
          ? 'Score sheet saved on this device; waiting to sync.'
          : 'Score sheet saved. Subject cards and report cards are updated.',
      );
    return saved;
  }
  return (
    <Context.Provider
      key={data.settings.academicCycleId}
      value={{
        data,
        role,
        setRole: () => {},
        update,
        importScores,
        notify,
        toast,
        storageError,
        allowedClasses:
          role === 'Teacher'
            ? assignedClassIdsForTeacher(data, user)
            : role === 'Student'
              ? linkedStudent
                ? [linkedStudent.classId]
                : []
              : data.classes,
        me: user?.name || 'Guest',
        ownId: linkedStudent?.id || (role === 'Student' ? '' : data.students[0]?.id || ''),
        user,
        authLoading,
        signIn,
        signOut,
        refresh,
        pendingCount,
        workspaceRevision: snapshot.current?.revision,
        connected,
        workspaceCached,
        cacheError,
        retrySaves,
        recoverPendingEntries,
        theme,
        setTheme: setThemeState,
        toggleTheme: () => setThemeState(theme === 'light' ? 'dark' : 'light'),
      }}
    >
      {mfaRequired ? (
        <main className="mfa-gate">
          <MfaSecurity required onVerified={completeMfa} onSignOut={signOut} />
        </main>
      ) : (
        children
      )}
      {pendingCount > 0 && pendingHidden && (
        <button className="pending-save-reminder" onClick={() => setPendingHidden(false)}>
          Review {pendingCount} pending save{pendingCount === 1 ? '' : 's'}
        </button>
      )}
      {pendingCount > 0 && !pendingHidden && (
        <aside className="pending-save-banner" aria-label="Pending saves">
          <button
            className="pending-save-toggle"
            aria-expanded={pendingExpanded}
            onClick={() => setPendingExpanded(!pendingExpanded)}
          >
            {pendingExpanded ? 'Hide details' : 'Show details'}
          </button>
          <strong>
            {pendingCount} pending save{pendingCount === 1 ? '' : 's'} —{' '}
            {pendingRef.current[0]?.conflict
              ? 'needs review — retained on this device.'
              : syncingNow
                ? 'syncing…'
                : 'retained on this device.'}
          </strong>
          <button onClick={() => setPendingHidden(true)}>Dismiss notice</button>
          {pendingExpanded && (
            <>
              <span>
                {storageError || 'Retained on this device until the database confirms the save.'}
              </span>
              {!pendingRef.current[0]?.conflict && (
                <button
                  disabled={syncingNow}
                  onClick={() => void retrySaves().catch((error) => notify(String(error)))}
                >
                  {syncingNow ? 'Syncing…' : 'Retry sync'}
                </button>
              )}
              <button
                onClick={() =>
                  download(
                    'pending-school-saves.json',
                    JSON.stringify(pendingRef.current, null, 2),
                    'application/json',
                  )
                }
              >
                Download pending entries
              </button>
              {storageError.includes('Conflict:') && (
                <>
                  <button
                    disabled={resolving || syncingNow}
                    onClick={() =>
                      void resolveConflict(true).catch((error) => notify(String(error)))
                    }
                  >
                    Keep my changed fields and retry
                  </button>
                  <button
                    disabled={resolving || syncingNow}
                    onClick={() =>
                      void resolveConflict(false).catch((error) => notify(String(error)))
                    }
                  >
                    Use database version for oldest save
                  </button>
                </>
              )}
            </>
          )}
        </aside>
      )}
      {saving && user && (
        <div className="cloud-save-overlay" role="status" aria-live="polite">
          {connected ? 'Saving changes…' : 'Saving on this device…'}
        </div>
      )}
    </Context.Provider>
  );
}

export const useStore = () => useContext(Context);
export function download(name: string, content: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function csv(name: string, rows: (string | number)[][]) {
  download(
    name,
    rows
      .map((r) =>
        r
          .map(
            (c) =>
              `"${String(c)
                .replace(/^[=+@-]/, "'$&")
                .replaceAll('"', '""')}"`,
          )
          .join(','),
      )
      .join('\r\n'),
    'text/csv;charset=utf-8',
  );
}
export async function backup(data: State) {
  download(
    `AOS_Backup_${new Date().toISOString().slice(0, 10)}.json`,
    await workspaceExport(data, authStorageKey),
    'application/json',
  );
}
