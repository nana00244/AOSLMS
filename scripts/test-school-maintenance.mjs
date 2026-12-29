import assert from 'node:assert/strict';

export async function testMaintenance({
  db,
  sql,
  campus,
  other,
  ns,
  uid,
  teacher,
  owner,
  setup,
  snap,
  open,
  patch,
  message,
  sibling,
}) {
  const before = await snap();
  const reset = (actor, revision, term = 1, id = campus) =>
    sql('select public.reset_school_term($1,$2,$3,$4,$5) rev', [
      actor,
      id,
      revision,
      setup.year,
      term,
    ]);
  await assert.rejects(reset(uid, before.revision - 1), { code: 'PT409' });
  await assert.rejects(reset(teacher, before.revision), { code: '42501' });
  await assert.rejects(reset(uid, before.revision, 1, other), { code: '42501' });
  await assert.rejects(reset(uid, before.revision, 0), { code: '22023' });
  const entries = {
    assignments: [
      { id: 'a', term: 'Term 1' },
      { id: 'b', term: '2' },
    ],
    submissions: [
      { id: 'sa', assignmentId: 'a' },
      { id: 'sb', assignmentId: 'b' },
    ],
    grades: { 'p|1|Art': {}, 'p|2|Art': {} },
    remarks: { 'p|1': 'one', 'p|2': 'two' },
    verified: ['p|1', 'p|2', 'q|1', 'q|3'],
    resources: [{ id: 'r', term: 1 }, { id: 'shared' }],
    payments: [
      { id: 'p', term: 1 },
      { id: 'prior', year: '2025/2026', term: 1 },
    ],
    studentBills: { test: { term: 1, year: setup.year } },
    settings: {
      reportStamps: { [setup.year + '|1']: 'old', [setup.year + '|2']: 'keep' },
      reportSignatures: {
        images: { room: 'keep' },
        cycle: before.document.settings.academicCycleId,
      },
    },
  };
  await sql(
    'insert into ' +
      ns +
      '.workspace_entries select * from ' +
      ns +
      '.split_workspace($1) on conflict(section,entry_key) do update set value=excluded.value',
    [entries],
  );
  const afterRevision = (await reset(uid, before.revision)).rev;
  const { document: after, revision } = await snap();
  assert.equal(revision, Number(afterRevision));
  assert.deepEqual(after.students, before.document.students);
  assert.equal(after.settings.term, before.document.settings.term);
  assert.notEqual(after.settings.academicCycleId, before.document.settings.academicCycleId);
  const settings = (await sql("select document->'settings' s from " + ns + '.school_workspace')).s;
  assert.equal(settings.reportSignatures.cycle, settings.academicCycleId);
  assert.deepEqual(settings.reportStamps, { [setup.year + '|2']: 'keep' });
  assert.deepEqual(after.verified, ['p|2', 'q|3']);
  assert.deepEqual(after.remarks, { 'p|2': 'two' });
  assert.deepEqual(after.grades, { 'p|2|Art': {} });
  assert.deepEqual(after.attendance, {});
  assert.deepEqual(after.conduct, {});
  assert.deepEqual(after.studentBills, {});
  for (const section of ['assignments', 'submissions', 'resources', 'payments'])
    assert.deepEqual(
      after[section].filter((row) => entries[section].some((item) => item.id === row.id)),
      [entries[section][1]],
    );
  const school = await open();
  assert.deepEqual(school.records.register, {});
  assert.deepEqual(school.records.marks, {});
  assert.equal(school.reset_revision, school.revision);
  await assert.rejects(patch(message), { code: 'PT409' });
  await patch({
    ...message,
    operation: crypto.randomUUID(),
    resetRevision: school.reset_revision,
    edits: [{ ...message.edits[0], before: null }],
  });
  const current = await open();
  const remove = async (actor, rev = current.revision, name = current.name) =>
    (
      await sql("select public.delete_group_school($1,$2,$3,'hosted',$4) result", [
        actor,
        campus,
        rev,
        name,
      ])
    ).result;
  await assert.rejects(remove(uid), { code: '42501' });
  await assert.rejects(remove(owner, current.revision - 1), { code: 'PT409' });
  await assert.rejects(remove(owner, current.revision, 'Other'), { code: 'PT409' });
  await db.exec('reset role');
  await sql('update auth.users set raw_app_meta_data=$1 where id=$2', [
    { aos_school: campus, aos_portal: 'school-v1' },
    uid,
  ]);
  await sql(
    "insert into storage.objects(bucket_id,name) values ('learning-files',$1),('student-photos',$2),('aos-recovery',$3)",
    [uid + '/file', other + '/keep', campus + '/vault'],
  );
  await db.exec('set role service_role');
  const batch = await remove(owner);
  assert.deepEqual(
    batch.files.map((f) => f.name).sort(),
    [uid + '/file', campus + '/vault'].sort(),
  );
  await assert.rejects(open(), { code: '42501' });
  await db.exec('reset role');
  for (const f of batch.files)
    await sql('delete from storage.objects where bucket_id=$1 and name=$2', [f.bucket_id, f.name]);
  await db.exec('set role service_role');
  assert.deepEqual(await remove(owner), { deleted: true });
  await db.exec('reset role');
  assert.equal(
    await sql('select id from auth.users where id in ($1,$2)', [uid, teacher]),
    undefined,
  );
  assert.equal(await sql('select id from public.aos_campuses where id=$1', [campus]), undefined);
  assert.equal(
    await sql('select id from private.recovery_points where school=$1', [campus]),
    undefined,
  );
  assert.equal((await sql('select to_regnamespace($1) n', [ns])).n, null);
  assert.deepEqual(
    await sql('select revision,records from public.aos_campuses where id=$1', [other]),
    sibling,
  );
  assert.equal((await sql('select name from storage.objects')).name, other + '/keep');
  const primary = await sql('select revision, document from public.school_workspace where id');
  await db.exec('set role authenticated');
  await assert.rejects(reset(owner, primary.revision, 2, null), { code: '42501' });
  await assert.rejects(remove(owner), { code: '42501' });
  await db.exec('set role service_role');
  await sql(
    "insert into public.workspace_entries values ('remarks','o:p|2',0,to_jsonb('remove'::text)),('remarks','o:p|3',0,to_jsonb('keep'::text))",
  );
  await reset(owner, primary.revision, 2, null);
  const primaryAfter = (await sql('select document from public.school_workspace where id'))
    .document;
  assert.deepEqual(primaryAfter.remarks, { 'p|3': 'keep' });
  assert.equal(primaryAfter.settings.term, primary.document.settings.term);
  const external = crypto.randomUUID();
  await sql(
    "insert into public.aos_campuses(id,group_id,kind,name,project,setup,changed_by) select $1,group_id,'linked','External','outside','{}',$2 from public.aos_campuses where id=$3",
    [external, owner, other],
  );
  await sql(
    'insert into public.aos_group_reports select group_id,id,gen_random_uuid(),now(),\'{"scope":"network"}\',changed_by,now() from public.aos_campuses where id=$1',
    [external],
  );
  await sql("select public.delete_group_school($1,$2,1,'linked','External')", [owner, external]);
  assert.equal(
    await sql('select source_id from public.aos_group_reports where campus_id=$1', [external]),
    undefined,
  );
  assert.deepEqual(
    await sql('select revision,records from public.aos_campuses where id=$1', [other]),
    sibling,
  );
  console.log('Term reset, stale edits, school deletion and sibling isolation passed');
}
