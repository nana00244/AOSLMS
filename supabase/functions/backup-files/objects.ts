type Job = {
  id: string;
  school: string;
  bucket: string;
  path: string;
  generation: string;
  secret: string;
  verified: string | null;
  restore_requested: boolean;
};
type ObjectStore = {
  read: (bucket: string, path: string) => Promise<Blob | null>;
  put: (bucket: string, path: string, data: Blob) => Promise<void>;
};
const vault = 'aos-recovery',
  size = 4 * 1024 * 1024;
async function hash(blob: Blob) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())),
  ).join('.');
}
// A manifest is written last. A retry validates any existing chunks before continuing.
export async function processObject(job: Job, store: ObjectStore) {
  const encoder = new TextEncoder(),
    base = job.school + '/' + job.id + '/';
  const key = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(job.secret.match(/../g)!, (h) => parseInt(h, 16)),
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt'],
  );
  const params = (part: string, iv: Uint8Array<ArrayBuffer>) => ({
    name: 'AES-GCM',
    iv,
    additionalData: encoder.encode(
      JSON.stringify([base, job.bucket, job.path, job.generation, part]),
    ),
  });
  async function seal(part: string, blob: Blob) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const bytes = await crypto.subtle.encrypt(params(part, iv), key, await blob.arrayBuffer());
    await store.put(vault, base + part, new Blob([iv, bytes]));
  }
  async function open(part: string, copy: Blob) {
    const bytes = await copy.arrayBuffer();
    return new Blob([
      await crypto.subtle.decrypt(
        params(part, new Uint8Array(bytes.slice(0, 12))),
        key,
        bytes.slice(12),
      ),
    ]);
  }
  let manifest = await store.read(vault, base + 'manifest');
  if (!manifest) {
    if (job.verified || job.restore_requested) throw Error('Missing sealed manifest');
    const file = await store.read(job.bucket, job.path);
    if (!file) throw Error('Missing original');
    const hashes = [];
    for (let i = 0; i * size < file.size; i++) {
      const chunk = file.slice(i * size, (i + 1) * size);
      hashes.push(await hash(chunk));
      if (!(await store.read(vault, base + i))) await seal(String(i), chunk);
    }
    await seal(
      'manifest',
      new Blob([JSON.stringify({ hashes, type: file.type, size: file.size })]),
    );
    manifest = await store.read(vault, base + 'manifest');
  }
  if (!manifest) throw Error('Missing backup');
  const meta = JSON.parse(await (await open('manifest', manifest)).text());
  const chunks: Blob[] = [];
  let total = 0;
  for (const [index, expected] of meta.hashes.entries()) {
    const blob = await store.read(vault, base + index);
    if (!blob) throw Error('Missing backup part');
    const chunk = await open(String(index), blob);
    if ((await hash(chunk)) !== expected) throw Error('Backup verification failed');
    if (job.restore_requested) chunks.push(chunk);
    total += chunk.size;
  }
  if (total !== meta.size) throw Error('Incomplete object');
  if (job.restore_requested) {
    let file = await store.read(job.bucket, job.path);
    if (!file) {
      await store.put(job.bucket, job.path, new Blob(chunks, { type: meta.type }));
      file = await store.read(job.bucket, job.path);
    }
    if (!file || file.size !== total) throw Error('Check existing file');
    for (const [i, expected] of meta.hashes.entries())
      if ((await hash(file.slice(i * size, (i + 1) * size))) !== expected)
        throw Error('Different file already exists');
  }
}
