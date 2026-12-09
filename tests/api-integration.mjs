import {Miniflare} from 'miniflare';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {generateKeyPair, exportJWK, SignJWT} from 'jose';
const {privateKey,publicKey} = await generateKeyPair('RS256');
const jwk = {...await exportJWK(publicKey), kid:'local-test-key', alg:'RS256'};
const issuer = 'https://test.cloudflareaccess.com';
const assertion = await new SignJWT({email:'owner@example.org'}).setIssuer(issuer)
  .setAudience('local-test-app').setSubject('owner').setExpirationTime('5m')
  .setProtectedHeader({alg:'RS256',kid:jwk.kid}).sign(privateKey);
const owner = {'Cf-Access-Jwt-Assertion':assertion};
const write = {...owner, origin:'https://demo.example','X-Portfolio-Editor':'1'};
const [folder] = process.argv.slice(2);
const mf = new Miniflare({
  modules:true, modulesRoot:resolve('dist/server'), scriptPath:resolve('dist/server/index.js'),
  modulesRules:[{type:'ESModule',include:['**/*.js'],fallthrough:true}],
  compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],
  d1Databases:['DB'],r2Buckets:['BUCKET'],
  bindings:{ACCESS_TEAM:'test',ACCESS_AUD:'local-test-app',ADMIN_EMAIL:'owner@example.org'},
  outboundService: async req => new URL(req.url).href === issuer+'/cdn-cgi/access/certs'
    ? Response.json({keys:[jwk]}) : new Response(null,{status:404}),
  serviceBindings:{ASSETS:async()=>new Response(null,{status:404})}
});
const get = (path, options) => mf.dispatchFetch('https://demo.example'+path, options);
try {
  const db = await mf.getD1Database('DB');
  for (const sql of readFileSync('drizzle/0000_right_mojo.sql','utf8').split('--> statement-breakpoint')) await db.prepare(sql.trim()).run();
  if (folder) {
    const s=JSON.parse(readFileSync(resolve(folder,'portfolio-backup.json')));
    await db.prepare('INSERT INTO portfolio_documents VALUES (?,?,?,?)').bind('main',JSON.stringify(s.data),s.revision,s.updatedAt).run();
    const bucket=await mf.getR2Bucket('BUCKET');
    for (const m of s.media) {
      const bytes=readFileSync(resolve(folder,'media',m.id));
      await bucket.put(m.id,bytes);
      await db.prepare('INSERT INTO portfolio_media VALUES (?,?,?,?,?,?)').bind(m.id,'migration',m.name,m.mime,m.size,m.created_at).run();
    }
    for (const p of s.data.projects.filter(p=>p.published)) {
      const detail=await get('/work/'+p.id);
      assert.equal(detail.status,200);
      assert((await detail.text()).includes(p.title));
      for(const src of new Set([p.cover,...p.images.map(x=>x.src)].filter(x=>x.startsWith('/media/')))) {
        const res=await get(src); assert.equal(res.status,200);
        assert.equal(createHash('sha256').update(new Uint8Array(await res.arrayBuffer())).digest('hex'),createHash('sha256').update(readFileSync(resolve(folder,src.slice(1)))).digest('hex'));
      }
    }
  }
  for (const route of ['/','/gallery','/about','/api/portfolio']) assert.equal((await get(route)).status,200,route);
  for (const route of ['/api/admin/content','/api/admin/migration']) assert.equal((await get(route)).status,401,route);
  assert.equal((await get('/api/admin/content',{headers:{'cf-access-jwt-assertion':'invalid'}})).status,401);
  const backup = await get('/api/admin/migration',{headers:owner});
  assert.equal(backup.status,200);
  const snapshot=await backup.json(); assert.equal(snapshot.format,1);
  const jpeg=Uint8Array.from([255,216,255,0,0,0,0,0,0,0,0,0]);
  const upload=await get('/api/admin/upload',{method:'POST',headers:{...write,'Content-Type':'image/jpeg'},body:jpeg});
  assert.equal(upload.status,201);
  const {src}=await upload.json();
  assert.equal((await get(src)).status,404);
  assert.equal((await get('/api/admin'+src,{headers:owner})).status,200);
  snapshot.data.profile.bio='local restore QA';
  const saved=await get('/api/admin/content',{method:'PUT',headers:{...write,'Content-Type':'application/json'},body:JSON.stringify(snapshot)});
  assert.equal(saved.status,200);
  assert.equal((await (await get('/api/portfolio')).json()).profile.bio,'local restore QA');
  console.log('페이지, 공개 API, 관리자 접근 제어 및 지정한 백업의 상세 페이지·이미지 검증 완료');
} finally { await mf.dispose(); }
