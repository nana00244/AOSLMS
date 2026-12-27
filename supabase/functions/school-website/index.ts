import { json, serveApi, readJson, serviceClient } from '../_shared/http.ts';
import { schoolScope } from '../../../src/schoolScope.ts';

serveApi(async (request) => {
  const input = await readJson(request, 1024);
  if (
    input.action !== 'public-content' ||
    Object.keys(input).some((k) => k !== 'action' && k !== 'school')
  )
    return json({ error: 'Unknown action' }, 400);
  const school = schoolScope(new URL(request.url).searchParams, input.school);
  if (school === undefined) return json({ error: 'Invalid school' }, 400);
  try {
    const client = serviceClient();
    if (school) {
      const result = await client.rpc('campus_site', { school_id: school });
      if (result.error) throw result.error;
      return result.data
        ? json({ site: result.data })
        : json({ error: 'Website unavailable' }, 404);
    }
    const { data, error } = await client
      .from('workspace_entries')
      .select('value')
      .eq('section', 'settings')
      .eq('entry_key', 'o:publicSite')
      .maybeSingle();
    if (error) throw error;
    const response = json({ site: data?.value ?? null });
    response.headers.set('Cache-Control', 'public, max-age=30, s-maxage=60');
    return response;
  } catch {
    return json({ error: 'Website content unavailable' }, 503);
  }
});
