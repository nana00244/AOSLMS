import { serviceClient } from '../_shared/http.ts';
import { processObject } from './objects.ts';
Deno.serve(async (request) => {
  const ticket = request.headers.get('x-backup-ticket');
  if (request.method !== 'POST' || !ticket || !/^[0-9a-f-]{36}$/.test(ticket))
    return new Response(null, { status: 403 });
  const client = serviceClient();
  const { data: job, error } = await client.rpc('claim_backup_file', { ticket });
  if (error || !job) return new Response(null, { status: 403 });
  try {
    await processObject(job, {
      async read(bucket, path) {
        const { data, error } = await client.storage.from(bucket).download(path);
        if (error) {
          const status = String((error as { statusCode?: string }).statusCode);
          if (status === '404' || error.message === 'Object not found') return null;
          throw error;
        }
        return data;
      },
      async put(bucket, path, data) {
        const { error } = await client.storage
          .from(bucket)
          .upload(path, data, {
            contentType: data.type || 'application/octet-stream',
            upsert: false,
          });
        if (error) throw error;
      },
    });
    const ack = await client.rpc('confirm_backup_file', {
      file_id: job.id,
      attempt: job.attempted,
    });
    if (ack.error) throw ack.error;
    return new Response(null, { status: 204 });
  } catch {
    console.error('Backup object requires review', job.id);
    return new Response(null, { status: 503 });
  }
});
