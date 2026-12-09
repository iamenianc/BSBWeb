/**
 * Student's Bible service worker.
 *
 * Build generations are namespaced: `bsb-precache-{buildId}` holds the shell
 * plus this build's hashed assets, synced scripture lives in `bsb-v{buildId}`,
 * and activation drops every previous generation so clients can never mix a
 * stale shell with new data. The precache manifest is emitted next to sw.js by
 * scripts/buildSw.mjs; nothing here needs build-time text substitution.
 *
 * Typechecked against the WebWorker lib via src/sw/tsconfig.sw.json (excluded
 * from the DOM-oriented app tsconfig). Worker globals go through the narrow
 * `sw` interface below rather than lib-provided service-worker typings.
 */

interface PostableClient {
  postMessage(message: unknown): void;
}

interface SwGlobal {
  registration: { scope: string };
  location: { origin: string; pathname: string };
  clients: {
    matchAll(options?: { includeUncontrolled?: boolean }): Promise<PostableClient[]>;
    claim(): Promise<void>;
  };
  skipWaiting(): void;
  addEventListener(
    type: 'install' | 'activate',
    listener: (event: { waitUntil(promise: Promise<unknown>): void }) => void,
  ): void;
  addEventListener(
    type: 'fetch',
    listener: (event: {
      request: Request;
      respondWith(response: Response | Promise<Response>): void;
    }) => void,
  ): void;
  addEventListener(
    type: 'message',
    listener: (event: { data: unknown; waitUntil(promise: Promise<unknown>): void }) => void,
  ): void;
}

const sw = self as unknown as SwGlobal;

interface PrecacheManifest {
  buildId: string;
  assets: string[];
}

let manifestPromise: Promise<PrecacheManifest> | null = null;

function scopeUrl(relative: string): string {
  return new URL(relative, sw.registration.scope).href;
}

async function getManifest(): Promise<PrecacheManifest> {
  if (!manifestPromise) {
    manifestPromise = (async () => {
      const res = await fetch(scopeUrl('precache-manifest.json'), { cache: 'no-store' });
      if (!res.ok) throw new Error('precache manifest unavailable');
      return (await res.json()) as PrecacheManifest;
    })();
  }
  return manifestPromise;
}

function precacheName(manifest: PrecacheManifest): string {
  return `bsb-precache-${manifest.buildId}`;
}

function namespaceName(manifest: PrecacheManifest): string {
  return `bsb-v${manifest.buildId}`;
}

function notify(payload: Record<string, unknown>): void {
  void (async () => {
    for (const client of await sw.clients.matchAll({ includeUncontrolled: true })) {
      client.postMessage(payload);
    }
  })();
}

sw.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const manifest = await getManifest();
      const cache = await caches.open(precacheName(manifest));
      const shell = scopeUrl('./');
      await cache.add(shell);
      await cache.addAll(manifest.assets.map((a) => scopeUrl(a)));
      sw.skipWaiting();
    })(),
  );
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const manifest = await getManifest();
      const keep = new Set([precacheName(manifest), namespaceName(manifest)]);
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n.startsWith('bsb-') && !keep.has(n)).map((n) => caches.delete(n)),
      );
      await sw.clients.claim();
    })(),
  );
});

sw.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== sw.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const manifest = await getManifest();
        const cache = await caches.open(precacheName(manifest));
        try {
          const fresh = await fetch(req);
          if (fresh.ok) await cache.put(scopeUrl('./'), fresh.clone());
          return fresh;
        } catch {
          const hit = await cache.match(scopeUrl('./'));
          if (hit) return hit;
          return new Response('Offline without a cached shell.', { status: 503 });
        }
      })(),
    );
    return;
  }

  const scopePath = new URL(sw.registration.scope).pathname.replace(/\/$/, '');
  const pathFromScope = url.pathname.startsWith(scopePath)
    ? url.pathname.slice(scopePath.length)
    : url.pathname.replace(/^\//, '');

  event.respondWith(
    (async () => {
      if (pathFromScope.startsWith('assets/') || pathFromScope.startsWith('fonts/')) {
        return immutableCacheFirst(pathFromScope);
      }
      if (pathFromScope.startsWith('bible/') || pathFromScope === 'fonts/fonts.css') {
        return namespaceServed(pathFromScope);
      }
      return fetch(req);
    })(),
  );
});

async function immutableCacheFirst(pathFromScope: string): Promise<Response> {
  const manifest = await getManifest();
  const cache = await caches.open(precacheName(manifest));
  const href = scopeUrl(pathFromScope);
  const hit = await cache.match(href);
  if (hit) return hit;
  const fresh = await fetch(href);
  if (fresh.ok && fresh.status === 200) await cache.put(href, fresh.clone());
  return fresh;
}

/**
 * Scripture sidecars and fonts.css serve from the current generation's
 * namespace with a background refresh, so corrections land on the next online
 * visit without blocking reads. Book bundles are pre-filled by bootstrap sync.
 */
async function namespaceServed(pathFromScope: string): Promise<Response> {
  const manifest = await getManifest();
  const ns = await caches.open(namespaceName(manifest));
  const href = scopeUrl(pathFromScope);
  const hit = await ns.match(href);
  if (hit) {
    void (async () => {
      try {
        const fresh = await fetch(href);
        if (fresh.ok && fresh.status === 200) await ns.put(href, fresh.clone());
      } catch {
        /* stay on the cached copy while offline */
      }
    })();
    return hit;
  }
  const fresh = await fetch(href);
  if (fresh.ok && fresh.status === 200) await ns.put(href, fresh.clone());
  return fresh;
}

/* ------------------------- installed-PWA bulk sync ------------------------- */

let abortController: AbortController | null = null;

async function collectWantedUrls(): Promise<string[]> {
  let bookCount = 66;
  try {
    const res = await fetch(scopeUrl('bible/books.json'));
    if (res.ok) {
      const parsed: unknown = await res.json();
      const list = Array.isArray(parsed) ? parsed : (parsed as { books?: unknown }).books;
      if (Array.isArray(list) && list.length > 0) bookCount = list.length;
    }
  } catch {
    /* fall back to the canonical 66-book canon */
  }
  const wanted: string[] = [];
  for (let i = 0; i < bookCount; i += 1) wanted.push(`bible/books/${i + 1}.json`);
  wanted.push('bible/search_verses.tsv');
  wanted.push('bible/xref_summaries.json');
  wanted.push('bible/section_summaries.json');
  return wanted.map(scopeUrl);
}

async function runBootstrap(): Promise<void> {
  abortController = new AbortController();
  const signal = abortController.signal;
  const manifest = await getManifest();
  const ns = await caches.open(namespaceName(manifest));
  const wanted = await collectWantedUrls();
  const cached = new Set<string>();
  for (const key of await ns.keys()) cached.add(key.url);
  const queue = wanted.filter((u) => !cached.has(u));
  const total = wanted.length;
  let done = total - queue.length;
  notify({ type: 'bsb-bootstrap-progress', done, total });

  let cursor = 0;
  const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
    for (;;) {
      const index = cursor;
      cursor += 1;
      const url = queue[index];
      if (url === undefined || signal.aborted) return;
      try {
        const res = await fetch(url, { signal });
        if (res.ok && res.status === 200) {
          await ns.put(url, res.clone());
          done += 1;
          notify({ type: 'bsb-bootstrap-progress', done, total });
        }
      } catch {
        /* leave uncached; a later launch resumes the diff */
      }
    }
  });
  await Promise.all(workers);
  if (signal.aborted) {
    notify({ type: 'bsb-bootstrap-stopped', done, total });
    return;
  }
  notify({ type: 'bsb-bootstrap-done', done, total });
}

sw.addEventListener('message', (event) => {
  const data = event.data as { type?: string } | undefined;
  if (!data) return;
  if (data.type === 'bsb-bootstrap-start') {
    event.waitUntil(runBootstrap());
  } else if (data.type === 'bsb-bootstrap-stop') {
    abortController?.abort();
  }
});