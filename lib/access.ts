import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
export type AccessConfig = {ACCESS_TEAM?: string; ACCESS_AUD?: string; ADMIN_EMAIL?: string};
const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export async function verifyOwner(assertion: string, config: AccessConfig, getKey?: JWTVerifyGetKey) {
  const team = config.ACCESS_TEAM;
  const audience = config.ACCESS_AUD;
  const owner = config.ADMIN_EMAIL?.trim().toLowerCase();
  if (!team || !/^[a-z0-9-]+$/.test(team) || !audience || !owner) throw Error('Access configuration missing');
  const issuer = 'https://' + team + '.cloudflareaccess.com';
  if (!keySets.has(issuer)) keySets.set(issuer, createRemoteJWKSet(new URL(issuer + '/cdn-cgi/access/certs')));
  const {payload} = await jwtVerify(assertion, getKey ?? keySets.get(issuer)!, {
    issuer, audience, algorithms: ['RS256'], requiredClaims: ['exp', 'sub', 'email'],
  });
  if (typeof payload.email !== 'string' || payload.email.trim().toLowerCase() !== owner || !payload.sub) return null;
  return {id: payload.sub, email: owner, name: owner};
}
