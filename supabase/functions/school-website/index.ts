import { json, serveApi, readJson, serviceClient } from '../_shared/http.ts';

serveApi(async (request) => {
  const input = await readJson(request, 1024);
  if (input.action !== 'public-content' || Object.keys(input).length !== 1)
    return json({ error: 'Unknown action' }, 400);
  try {
    const client = serviceClient();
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
