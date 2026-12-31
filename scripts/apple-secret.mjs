// Makes the "Secret Key" Supabase needs for Apple sign-in on the website. Apple limits it to 6 months: re-run before it expires.
// Usage: node scripts/apple-secret.mjs <path/to/AuthKey_XXXXXXXXXX.p8> <KEY_ID> <TEAM_ID> <SERVICES_ID>
import { readFileSync } from 'node:fs';
import { importPKCS8, SignJWT } from 'jose';

const [file, keyId, teamId, servicesId] = process.argv.slice(2);
if (!servicesId) {
  console.error('Usage: node scripts/apple-secret.mjs <AuthKey.p8> <KEY_ID> <TEAM_ID> <SERVICES_ID>');
  process.exit(1);
}
const now = Math.floor(Date.now() / 1000);
const exp = now + 180 * 24 * 3600;
const key = await importPKCS8(readFileSync(file, 'utf8'), 'ES256');
const jwt = await new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: keyId }).setIssuer(teamId).setSubject(servicesId)
  .setAudience('https://appleid.apple.com').setIssuedAt(now).setExpirationTime(exp).sign(key);
console.error(`Paste this into Supabase > Authentication > Apple > Secret Key. Expires ${new Date(exp * 1000).toDateString()}.\n`);
console.log(jwt);
