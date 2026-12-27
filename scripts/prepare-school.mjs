// Generate just the public deployment files for a separate school checkout.
// Never relink the live CLI project, copy secrets or overwrite an installation.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import primary from '../src/school-site.json' with { type: 'json' };
import current from '../src/supabase-project.json' with { type: 'json' };
const source = process.argv[2];
if (!source) throw Error('Pass a school configuration JSON file. See docs/school-exchange.md.');
const settings = z
  .strictObject({
    project: z.string().regex(/^[a-z]{20}$/),
    site: z
      .string()
      .regex(/^https:\/\/[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/)
      .refine((s) => new URL(s).origin === s && !s.includes('..')),
    brand: z
      .string()
      .trim()
      .min(2)
      .max(60)
      .regex(/^[\p{L}\p{N} .’'-]+$/u),
    vercel: z.string().regex(/^prj_[a-zA-Z0-9]{10,}$/),
    repository: z.string().regex(/^[a-z0-9][a-z0-9._-]+$/),
    publishableKey: z.string().regex(/^sb_publishable_[\w-]{20,}$/),
  })
  .safeParse(JSON.parse(readFileSync(source, 'utf8')));
if (!settings.success)
  throw Error('Invalid public school configuration. Check the format and key type.');
const { publishableKey, ...school } = settings.data;
if (
  ['project', 'site', 'vercel', 'repository'].some((k) => school[k] === primary[k]) ||
  publishableKey === current.publishableKey
)
  throw Error(
    'Use a separate Supabase project, key, origin, Vercel project and repository for each school.',
  );
const root = join('.temp', 'deployments', school.project);
mkdirSync(join('.temp', 'deployments'), { recursive: true });
mkdirSync(root);
for (const dir of ['src', 'public']) mkdirSync(join(root, dir));
const write = (name, body) =>
  writeFileSync(
    join(root, name),
    typeof body === 'string' ? body : JSON.stringify(body, null, 2) + '\n',
    { flag: 'wx' },
  );
write('src/school-site.json', { ...school, usePrimaryDefaults: false });
write('src/supabase-project.json', {
  url: 'https://' + school.project + '.supabase.co',
  publishableKey,
});
const deployment = readFileSync('vercel.json', 'utf8').replaceAll(
  primary.project + '.supabase.co',
  school.project + '.supabase.co',
);
if (
  !deployment.includes('https://' + school.project + '.supabase.co') ||
  !deployment.includes('wss://' + school.project + '.supabase.co')
)
  throw Error('Inspect the connection policy before deployment.');
write('vercel.json', deployment);
const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
write('public/manifest.webmanifest', {
  ...manifest,
  name: school.brand + ' School',
  short_name: school.brand,
  icons: manifest.icons.map((icon) => ({ ...icon, src: './school-mark.svg' })),
});
write(
  'index.html',
  readFileSync('index.html', 'utf8')
    .replace('./crest.svg', './school-mark.svg')
    .replace(/<meta\s+name="description"[^>]*>/, '')
    .replace(/<meta\s+property="og:[^>]*>/g, '')
    .replace(/<title>.*?<\/title>/, '<title>' + school.brand + ' School</title>'),
);
console.log(
  'Public configuration prepared in ' +
    root +
    '. Apply to the new school checkout only. No services have been provisioned.',
);
