import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validatePublicEnvironment, validateSchoolDeployment } from './scripts/public-environment';
import deployment from './vercel.json';

/** Build the offline inventory from emitted files, including lazy chunks and local fonts. */
function offlineApp(): Plugin {
  let publicDir = '';
  return {
    name: 'aos-offline-app',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      validatePublicEnvironment(config.env);
      validateSchoolDeployment(config.env, process.env);
      publicDir = config.publicDir;
    },
    generateBundle(_, bundle) {
      const contents = new Map<string, string | Uint8Array>();
      for (const [name, file] of Object.entries(bundle)) {
        if (!name.endsWith('.map'))
          contents.set(name, file.type === 'chunk' ? file.code : file.source);
      }
      const visit = (directory: string, prefix = '') => {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
          const name = `${prefix}${entry.name}`;
          if (entry.name.startsWith('.') || /\.(env|pem|key|sql|map|log|bak|md)$/i.test(name))
            throw new Error(`Private or authoring file must not be deployed from public/: ${name}`);
          if (entry.isDirectory()) visit(join(directory, entry.name), `${name}/`);
          else if (entry.isFile()) contents.set(name, readFileSync(join(directory, entry.name)));
        }
      };
      // Link previews and offline navigations must not show the primary school's identity
      // before JavaScript loads the requested school's public content.
      const index = contents.get('index.html');
      if (typeof index !== 'string') throw Error('School website shell missing');
      const hosted = index
        .replace(/<meta\s+(?:name="description"|property="og:[^"]+")[^>]*>/g, '')
        .replace(/<link rel="manifest"[^>]*>/, '')
        .replace('./crest.svg', './school-mark.svg')
        .replace(/<title>.*?<\/title>/, '<title>School portal</title>');
      this.emitFile({ type: 'asset', fileName: 'school.html', source: hosted });
      contents.set('school.html', hosted);
      if (publicDir) visit(publicDir);
      // These parsers and workers are only needed after fetching a private Office file.
      // Avoid installing 17 MB of binary assets on every school device.
      const names = [...contents.keys()]
        .filter(
          (name) =>
            !/^assets\/(?:render-worker-.*\.js|(?:(?:docx|xlsx|pptx)_parser|legacy_(?:doc|xls|ppt)_direct)_bg-.*\.wasm)$/.test(
              name,
            ),
        )
        .sort();
      const notices = ['ooxml', 'ooxml-legacy-office'].flatMap((pkg) => [
        pkg,
        ...['LICENSE', 'THIRD_PARTY_NOTICES.md'].map((file) =>
          readFileSync(join('node_modules', '@silurus', pkg, file), 'utf8'),
        ),
      ]);
      this.emitFile({ type: 'asset', fileName: 'office-licenses.txt', source: notices.join('\n') });
      // Worker behavior changes also need a distinct cache, even when all app assets match.
      const digest = createHash('sha256').update(offlineApp.toString()).update('\0');
      for (const name of names)
        digest.update(name).update('\0').update(contents.get(name)!).update('\0');
      const version = digest.digest('hex').slice(0, 20);
      this.emitFile({
        type: 'asset',
        fileName: 'service-worker.js',
        source: `// Generated from the complete production asset inventory. No private API responses are cached.
const PREFIX = 'aos-app-shell-';
const CACHE = PREFIX + ${JSON.stringify(version)};
const FILES = ${JSON.stringify(names)};
const BASE = new URL('./', self.location.href);
const URLS = FILES.map(name => new URL(name, BASE).href);
const KNOWN = new Set(URLS);
const INDEX = new URL('index.html', BASE).href;
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      // Only reuse immutable, content-hashed assets from a previously complete AOS cache.
      // Always refresh the app entry and unversioned public resources.
      const previous = (await caches.keys()).filter(name => name.startsWith(PREFIX) && name !== CACHE);
      const missing = [];
      for (const url of URLS) {
        let stored;
        if (/[/]assets[/][^/]+-[a-zA-Z0-9_-]{8,}[.][a-z0-9]+$/.test(url)) {
          for (const name of previous) {
            stored = await caches.match(url, { cacheName: name });
            if (stored) break;
          }
        }
        if (stored) await cache.put(url, stored);
        else missing.push(new Request(url, { cache: 'no-cache' }));
      }
      await cache.addAll(missing);
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
    // A replacement waits until existing tabs close, preserving their current code and edits.
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type !== 'AOS_OFFLINE_STATUS' || !event.ports[0]) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const complete = (await Promise.all(URLS.map(url => cache.match(url)))).every(Boolean);
    event.ports[0].postMessage({ ready: complete, version: CACHE });
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== BASE.origin) return;
  const hosted = url.pathname === '/s' || url.pathname.startsWith('/s/');
  const navigation = request.mode === 'navigate' && (hosted || url.pathname === BASE.pathname || url.pathname === new URL(INDEX).pathname);
  const school = hosted || url.searchParams.has('school');
  url.search = '';
  url.hash = '';
  if (!navigation && !KNOWN.has(url.href)) return;
  const key = navigation ? (school ? new URL('school.html', BASE).href : INDEX) : url.href;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const stored = await cache.match(key);
    if (stored) return stored;
    // Missing/evicted data must fail visibly offline; never substitute HTML for an asset or API.
    return fetch(request);
  })());
});
`,
      });
    },
  };
}

export default defineConfig({
  base: './',
  // Do not expose every VITE_* variable supplied by the host (including Vercel metadata).
  envPrefix: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_DEMO_MODE'],
  plugins: [react(), offlineApp()],
  optimizeDeps: { exclude: ['@silurus/ooxml', '@silurus/ooxml-legacy-office'] },
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Stable, independently cached question packs avoid re-downloading all grades on an edit.
          return id.match(/\/src\/(?:learningHub|nacca)\/(\w+Bank)\.json$/)?.[1];
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 3000,
    allowedHosts: ['localhost'],
    cors: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 3000,
    headers: Object.fromEntries(
      deployment.headers[0].headers.map(({ key, value }) => [key, value]),
    ),
  },
});
