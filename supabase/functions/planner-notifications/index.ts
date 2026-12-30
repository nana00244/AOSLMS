import { z } from 'zod';
import { authenticate, serveApi, readJson, json, errorResponse } from '../_shared/http.ts';
import { profileUser, manages } from '../learning-hub/rules.ts';

const input = z
  .object({
    year: z.string().trim().min(1).max(200),
    read: z.array(z.string().uuid()).max(50).optional(),
  })
  .strict();

serveApi(async (request) => {
  if (request.method === 'OPTIONS') return json({});
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const { client, profile } = await authenticate(request, 'learning-hub');
    const user = profileUser(profile);
    if (!user.active || !['Teacher', 'Administrator'].includes(user.role))
      return json({ error: 'Staff access required.' }, 403);
    const { year, read } = input.parse(await readJson(request, 8192));
    const admin = user.role === 'Administrator';
    // The shared alert table is scoped to the campus verified during authentication.
    const alerts = () => (client.baseClient ?? client).from('planner_alerts');
    const scope = <
      T extends {
        eq: (key: string, value: string) => T;
        is: (key: string, value: null) => T;
        neq: (key: string, value: string) => T;
      },
    >(
      query: T,
    ) => {
      const q = query.eq('recipient', user.id).eq('school_year', year);
      const school = client.campusId ? q.eq('campus_id', client.campusId) : q.is('campus_id', null);
      return admin ? school : school.neq('event', 'submitted');
    };
    if (read?.length) {
      const { error } = await scope(alerts().update({ read_at: new Date().toISOString() }))
        .is('read_at', null)
        .in('id', read);
      if (error) throw error;
    }
    const { data, error } = await scope(
      alerts().select(
        'id,plan_id,event,is_scheme,term,week,class_id,subject,author,created_at,read_at',
      ),
    )
      .order('read_at', { ascending: false, nullsFirst: true })
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return json({ items: data.filter((row) => manages(user, row.class_id, row.subject)) });
  } catch (error) {
    return errorResponse(error, 'Could not load planner alerts.');
  }
});
