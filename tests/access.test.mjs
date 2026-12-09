import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair, SignJWT} from 'jose';
import {verifyOwner} from '../lib/access.ts';
test('Access identity requires the expected signature, audience, issuer, expiry and owner', async () => {
  const {privateKey,publicKey} = await generateKeyPair('RS256');
  const config = {ACCESS_TEAM:'test', ACCESS_AUD:'admin-app',ADMIN_EMAIL:'owner@example.org'};
  const token = (email, audience='admin-app', expiry='2m') => new SignJWT({email}).setSubject('subject').setIssuer('https://test.cloudflareaccess.com').setAudience(audience).setExpirationTime(expiry).setProtectedHeader({alg:'RS256'}).sign(privateKey);
  const verify = async signed => verifyOwner(signed,config,async()=>publicKey);
  assert.equal((await verify(await token('owner@example.org'))).id,'subject');
  assert.equal(await verify(await token('other@example.org')),null);
  await assert.rejects(verify(await token('owner@example.org','different')));
  await assert.rejects(verify(await token('owner@example.org','admin-app',1)));
});
