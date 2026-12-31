import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { schoolKey } from '../currentSchool';
import { supabase } from '../supabase';
import type { Resource } from '../data';
import { extension, youtubeEmbed } from '../services/resourceMedia';

const row = z.object({
  item_key: z.string().regex(/^[0-9a-f]{16}$/),
  saved_ms: z.number().int().positive().safe(),
  page: z.number().int().min(1).max(1000000),
  x: z.number().min(0).max(1e9),
  y: z.number().min(0).max(1e9),
  seconds: z.number().min(0).max(31536000),
  zoom: z.number().min(0).max(4),
});
type Row = z.infer<typeof row>;
type Position = Pick<Row, 'x' | 'y' | 'page' | 'seconds'>;
export type Part = 'text' | 'link' | 'file' | 'plain';
export type Bookmark = Position & {
  zoom: number;
  save: (patch: Partial<Position>) => void;
  setZoom: (scale: number) => void;
  flush: () => void;
};
const empty = { page: 1, x: 0, y: 0, seconds: 0, zoom: 0 };
const noop = () => {};
const inactive: Bookmark = { ...empty, save: noop, setZoom: noop, flush: noop };
const ReadingContext = createContext<Partial<Record<Part, Bookmark>>>({});
export const useBookmark = (part: Part = 'file') => useContext(ReadingContext)[part] ?? inactive;

// Compact, deterministic cache key only. Authentication and row policies enforce ownership.
function fingerprint(value: string) {
  let a = 2166136261,
    b = 5381;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    a = Math.imul(a ^ code, 16777619);
    b = Math.imul(b, 33) ^ code;
  }
  return [a, b].map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
}
type ReadingItem = Pick<Resource, 'id' | 'filename' | 'storagePath' | 'url'> &
  Partial<Pick<Resource, 'content' | 'type'>>;
type Scope = 'resource' | 'assignment' | 'submission';

export function readingKeys(r: ReadingItem, scope: Scope = 'resource', draft?: File) {
  const file = draft ? 'draft' : r.storagePath || (r.url?.startsWith('data:') ? r.url : undefined);
  const link = r.url && !r.url.startsWith('data:') ? r.url : undefined;
  const ext = extension(r.filename || r.storagePath || r.type || '');
  const keys: Partial<Record<Part, { place: string; scale: string }>> = {};
  function add(part: Part, version: string, format: string) {
    keys[part] = {
      // Preserve existing library keys. Coursework IDs can overlap with one another.
      place: fingerprint(
        schoolKey(
          JSON.stringify(
            scope === 'resource' ? [r.id, part, version] : [scope, r.id, part, version],
          ),
        ),
      ),
      scale: fingerprint(schoolKey('zoom:' + format)),
    };
  }
  if (r.content) add('text', r.content, 'text');
  if (link) add('link', link, youtubeEmbed(link) ? 'video' : 'web');
  if (file) {
    const format = ext.replace(/^(doc|xls|ppt)x$/, '$1');
    add(
      'file',
      file,
      ['mp4', 'webm'].includes(ext) ? 'video' : ['csv', 'txt'].includes(ext) ? 'text' : format,
    );
    if (['docx', 'xlsx', 'pptx'].includes(ext)) add('plain', file, 'text');
  }
  return keys;
}

const table = 'resource_reading_progress';
// A selected file has no permanent ID yet. Only its format preference can sync.
const draftPositions = new WeakMap<File, Map<string, Position>>();
async function openReader(owner: string, keys: ReturnType<typeof readingKeys>, draft?: File) {
  const positions = draft ? (draftPositions.get(draft) ?? new Map<string, Position>()) : undefined;
  if (draft && positions) draftPositions.set(draft, positions);
  const ids = [
    ...new Set(Object.values(keys).flatMap((k) => (draft ? [k.scale] : [k.place, k.scale]))),
  ];
  const local = (id: string) => schoolKey('reading:v1:' + owner + ':' + id);
  const rows = new Map<string, Row>();
  const dirty = new Set<string>();
  function remember(value: Row) {
    try {
      localStorage.setItem(local(value.item_key), JSON.stringify(value));
    } catch {
      /* Private browsing. */
    }
  }
  for (const id of ids) {
    try {
      const value = row.safeParse(JSON.parse(localStorage.getItem(local(id)) ?? 'null'));
      if (value.success && value.data.item_key === id) rows.set(id, value.data);
    } catch {
      /* Ignore damaged or unavailable local storage. */
    }
  }
  if (supabase && navigator.onLine && ids.length) {
    try {
      const { data, error } = await supabase
        .from(table)
        .select('item_key,page,x,y,seconds,zoom,saved_ms')
        .eq('user_id', owner)
        .in('item_key', ids)
        .abortSignal(AbortSignal.timeout(3000));
      if (!error && Array.isArray(data)) {
        const remote = new Map<string, Row>();
        for (const item of data) {
          const result = row.safeParse(item);
          if (result.success) remote.set(result.data.item_key, result.data);
        }
        for (const id of ids) {
          const cloud = remote.get(id),
            cached = rows.get(id);
          if (cloud && (!cached || cloud.saved_ms > cached.saved_ms)) {
            rows.set(id, cloud);
            remember(cloud);
          } else if (cached && (!cloud || cached.saved_ms > cloud.saved_ms)) dirty.add(id);
        }
      }
    } catch {
      /* Saved local progress can still be used offline. */
    }
  }

  let timer: number | undefined, cacheTimer: number | undefined;
  function persist() {
    window.clearTimeout(cacheTimer);
    cacheTimer = undefined;
    for (const key of dirty) remember(rows.get(key)!);
  }
  function flush() {
    persist();
    window.clearTimeout(timer);
    timer = undefined;
    if (!dirty.size || !supabase || !navigator.onLine) return;
    const changes = [...dirty].map((id) => ({ ...rows.get(id)!, user_id: owner }));
    dirty.clear();
    const retry = () => changes.forEach((r) => dirty.add(r.item_key));
    void supabase
      .from(table)
      .upsert(changes, { onConflict: 'user_id,item_key' })
      .then(({ error }) => {
        if (error) retry();
      }, retry);
  }
  function update(id: string, patch: Partial<Position> & { zoom?: number }) {
    const previous = rows.get(id);
    if (Object.entries(patch).every(([k, v]) => (previous ?? empty)[k as keyof typeof empty] === v))
      return;
    const result = row.safeParse({
      ...empty,
      ...previous,
      ...patch,
      item_key: id,
      saved_ms: Math.max(Date.now(), (previous?.saved_ms ?? 0) + 1),
    });
    if (!result.success) return;
    rows.set(id, result.data);
    dirty.add(id);
    cacheTimer ??= window.setTimeout(persist, 200);
    timer ??= window.setTimeout(flush, 8000);
  }
  const marks: Partial<Record<Part, Bookmark>> = {};
  for (const part of Object.keys(keys) as Part[]) {
    const { place, scale } = keys[part]!;
    const draftKey = owner + ':' + part;
    marks[part] = {
      ...empty,
      ...(positions ? positions.get(draftKey) : rows.get(place)),
      zoom: rows.get(scale)?.zoom || 0,
      save: (patch) => {
        if (positions) positions.set(draftKey, { ...empty, ...positions.get(draftKey), ...patch });
        else update(place, patch);
      },
      setZoom: (zoom) => update(scale, { zoom }),
      flush,
    };
  }
  return { marks, flush };
}

export function ReadingProgress({
  userId,
  resource,
  scope = 'resource',
  draft,
  children,
}: {
  userId?: string;
  resource: ReadingItem;
  scope?: Scope;
  draft?: File;
  children: ReactNode;
}) {
  const keys = useMemo(
    () => readingKeys(resource, scope, draft),
    [
      scope,
      draft,
      resource.id,
      resource.filename,
      resource.type,
      resource.storagePath,
      resource.content,
      resource.url,
    ],
  );
  const [state, set] = useState<{
    owner: string;
    keys: typeof keys;
    session: Awaited<ReturnType<typeof openReader>>;
  }>();
  useEffect(() => {
    if (!userId) return;
    let closed = false;
    let close = noop;
    void openReader(userId, keys, draft).then((session) => {
      if (closed) return;
      set({ owner: userId, keys, session });
      const flush = session.flush;
      const hide = () => {
        if (document.hidden) flush();
      };
      document.addEventListener('visibilitychange', hide);
      window.addEventListener('pagehide', flush);
      window.addEventListener('online', flush);
      close = () => {
        document.removeEventListener('visibilitychange', hide);
        window.removeEventListener('pagehide', flush);
        window.removeEventListener('online', flush);
        flush();
      };
    });
    return () => {
      closed = true;
      close();
    };
  }, [userId, keys, draft]);
  if (!userId) return children;
  if (!state || state.owner !== userId || state.keys !== keys)
    return <p role="status">{scope === 'resource' ? 'Opening resource…' : 'Opening preview…'}</p>;
  return <ReadingContext.Provider value={state.session.marks}>{children}</ReadingContext.Provider>;
}
