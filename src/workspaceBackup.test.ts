import { expect, test } from 'vitest';
import { emptyState } from './emptyState';
import { checksum, readWorkspaceBackup, workspaceExport } from './workspaceBackup';

function school() {
  const state = emptyState();
  state.settings.year = '2026/2027';
  state.users = [
    { id: 'admin', name: 'Head', email: '', role: 'Administrator', active: true, classes: [] },
  ];
  return state;
}
const file = async (data = school()) => new Blob([await workspaceExport(data, 'aos')]);

test('preview preserves current logins and logs, counts removals and allows existing v1 admin copies', async () => {
  const saved = school();
  const current = school();
  current.users[0].name = 'Acting head';
  current.grades['test|1|Maths'] = { sba: 50, exam: 38, remark: '' };
  const preview = await readWorkspaceBackup(await file(saved), 'aos', current);
  expect(preview.removals).toBe(1);
  expect(preview.replacement.users).toBe(current.users);
  expect(preview.replacement.logs).toBe(current.logs);
  const payload = JSON.stringify(saved);
  const legacy = new Blob([
    JSON.stringify({ format: 'aos-backup-v1', payload, checksum: await checksum(payload) }),
  ]);
  expect((await readWorkspaceBackup(legacy, 'aos', current)).legacy).toBe(true);
});
test('rejects tampering, cross-school imports, old years and incomplete role projections', async () => {
  const current = school();
  const exported = await file();
  await expect(readWorkspaceBackup(exported, 'other', current)).rejects.toThrow('another school');
  const damaged = new Blob([(await exported.text()).replace('Head', 'Fake')]);
  await expect(readWorkspaceBackup(damaged, 'aos', current)).rejects.toThrow('checksum');
  const prior = school();
  prior.settings.year = '2025/2026';
  await expect(readWorkspaceBackup(await file(prior), 'aos', current)).rejects.toThrow(
    'academic year',
  );
  const teacher = school();
  teacher.users[0].role = 'Teacher';
  await expect(readWorkspaceBackup(await file(teacher), 'aos', current)).rejects.toThrow(
    'administrator',
  );
});
test('rejects an oversized change set before storage or network activity', async () => {
  const saved = school();
  for (let n = 0; n <= 10000; n++) saved.remarks[String(n)] = 'Hello';
  await expect(readWorkspaceBackup(await file(saved), 'aos', school())).rejects.toThrow(
    'one browser save',
  );
});
