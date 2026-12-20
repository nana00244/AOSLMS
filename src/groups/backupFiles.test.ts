import { it, expect } from 'vitest';
import { processObject } from '../../supabase/functions/backup-files/objects';
it('restores a missing attachment, rejects corruption and never overwrites an existing file', async () => {
  const job = {
    id: 'point',
    school: 'school',
    secret: 'fa'.repeat(32),
    bucket: 'learning-files',
    path: 'user/file',
    generation: 'v1',
    verified: null,
    restore_requested: false,
  };
  const path = 'learning-files/user/file',
    files = new Map([[path, new Blob(['private lesson'], { type: 'text/plain' })]]);
  const store = {
    read: async (b: string, p: string) => files.get(b + '/' + p) ?? null,
    put: async (b: string, p: string, data: Blob) => {
      files.set(b + '/' + p, data);
    },
  };
  await processObject(job, store);
  expect(await files.get('aos-recovery/school/point/0')!.text()).not.toContain('private lesson');
  files.delete(path);
  job.restore_requested = true;
  await processObject(job, store);
  expect(await files.get(path)!.text()).toBe('private lesson');
  files.set(path, new Blob(['other']));
  await expect(processObject(job, store)).rejects.toThrow();
  expect(await files.get(path)!.text()).toBe('other');
  files.set('aos-recovery/school/point/0', new Blob(['corrupt']));
  await expect(processObject(job, store)).rejects.toThrow();
});
