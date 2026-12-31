// Writes public web pages the app stores require: Privacy Policy, Terms of Use and an account-deletion page.
// Runs before every build (npm run build) so the pages always match src/data/legal.ts. Output: public/*.html
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const src = readFileSync(new URL('../src/data/legal.ts', import.meta.url), 'utf8');
const brand = JSON.parse(readFileSync(new URL('../shared/brand.json', import.meta.url), 'utf8'));

// legal.ts is plain data: pull the two arrays out without compiling TypeScript.
function section(name) {
  const m = new RegExp(`export const ${name}[^=]*= (\\[[\\s\\S]*?\\n\\]);`).exec(src);
  if (!m) throw new Error(`Could not find ${name} in src/data/legal.ts`);
  return new Function(`return ${m[1]}`)();
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const page = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · ${esc(brand.fullName)}</title>
<meta name="robots" content="index,follow">
<style>body{font:17px/1.55 system-ui,sans-serif;max-width:42rem;margin:0 auto;padding:1.5rem;color:#1d2a1a;background:#f7f8f1}h1{color:#3d5a28}h2{font-size:1.05rem;margin-top:1.6rem}a{color:#3d5a28}footer{margin-top:2.5rem;font-size:.85rem;color:#5b6b52}</style></head>
<body><p><a href="/">← ${esc(brand.fullName)}</a></p><h1>${esc(title)}</h1>
${body}
<footer>${esc(brand.builtBy)} · Version ${esc(brand.legalVersion)} · Updated ${esc(brand.legalUpdated)}</footer></body></html>
`;
const sections = (list) => list.map((s) => `<h2>${esc(s.title)}</h2><p>${esc(s.body)}</p>`).join('\n');

mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
const out = (f, html) => writeFileSync(new URL(`../public/${f}`, import.meta.url), html);
out('privacy.html', page('Privacy Policy', `<p><em>A free student project for education only.</em></p>${sections(section('PRIVACY'))}`));
out('terms.html', page('Terms of Use', `<p><em>A free student project for education only.</em></p>${sections(section('TERMS'))}`));
out(
  'delete-account.html',
  page(
    'Delete your account',
    `<p>You can delete your account and its data yourself:</p>
<ol><li>Open ${esc(brand.fullName)} (the app or the website) and sign in.</li><li>Open <strong>Menu → Account → Delete</strong>.</li><li>Type <strong>DELETE</strong> and confirm.</li></ol>
<p>This permanently removes your account, your saved scans, your acceptance records and your sign-in details from our servers. Plant photos are never stored on our servers. Anonymous scan counters are removed automatically within a few days.</p>
<p>Cannot sign in? Use the Contact page in the app or website and ask us to delete the account. We will confirm by email and delete it within 30 days.</p>`,
  ),
);
console.log('legal pages written to public/');
