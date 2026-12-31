// Apple requires apps to revoke Sign in with Apple when an account is deleted. The iPhone app asks Apple for a fresh
// one-time code, and this trades it for a token and revokes that. Needs APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY.
import { importPKCS8, SignJWT } from 'jose';
import { config } from './config.js';

const APPLE = 'https://appleid.apple.com';
const CLIENT_ID = 'org.infiniterobotics96.nativewatch'; // codes from the iPhone app belong to the bundle id

const post = (path, form) =>
  fetch(`${APPLE}${path}`, { method: 'POST', body: new URLSearchParams(form), signal: AbortSignal.timeout(8000) });

/** True when Apple confirmed the revocation. Never throws: a problem at Apple must not block deleting the account. */
export async function revokeAppleSignIn(code) {
  const { teamId, keyId, privateKey } = config.apple;
  if (!code || !teamId || !keyId || !privateKey) return false;
  try {
    const secret = await new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: keyId }).setIssuer(teamId).setSubject(CLIENT_ID)
      .setAudience(APPLE).setIssuedAt().setExpirationTime('5m').sign(await importPKCS8(privateKey, 'ES256'));
    const auth = { client_id: CLIENT_ID, client_secret: secret };
    const r = await post('/auth/token', { ...auth, grant_type: 'authorization_code', code });
    const t = await r.json();
    if (!r.ok || !t.refresh_token) throw new Error(`token: ${t.error || r.status}`);
    const done = await post('/auth/revoke', { ...auth, token: t.refresh_token, token_type_hint: 'refresh_token' });
    if (!done.ok) throw new Error(`revoke: ${done.status}`);
    return true;
  } catch (err) {
    console.error('[apple] could not revoke sign-in:', err.message);
    return false;
  }
}
