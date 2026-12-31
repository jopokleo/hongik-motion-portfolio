import {Miniflare} from 'miniflare';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const origin='https://demo.example';
let owner, write;
const pending=new Map();
let mockToken='test-MYBOX-connection-first';
let storageRequests=0;
const [folder] = process.argv.slice(2);
const mf = new Miniflare({
  modules:true, modulesRoot:resolve('dist/server'), scriptPath:resolve('dist/server/index.js'),
  modulesRules:[{type:'ESModule',include:['**/*.js'],fallthrough:true}],
  compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],
  d1Databases:['DB'],
  bindings:{PORTFOLIO_ORIGIN:origin,OWNER_GITHUB_ID:'123',GITHUB_CLIENT_ID:'demo',GITHUB_CLIENT_SECRET:'integration-test-only-secret-of-sufficient-length'},
  outboundService:async req=>{
    const url=new URL(req.url);
    if(url.hostname==='open-api.mybox.naver.com'&&url.pathname.endsWith('/resources')){
      assert.equal(req.headers.get('Authorization'),'Bearer '+mockToken);
      if(url.pathname==='/v1/drive/resources')return Response.json({resources:[{name:'작품',resourceId:'dir=',type:'folder'},{name:'비공개',resourceId:'skip',type:'folder',isHidden:true},{name:'메모',type:'file',resourceId:'doc'}],responseMetaData:{nextCursor:'more'}});
      assert.equal(url.pathname,'/v1/drive/folders/dir%3D/resources');
      return Response.json({resources:[{name:'제품.mp4',resourceId:'abc',type:'file',category:'video',size:300}]});
    }
    if(url.pathname==='/v1/drive/files/abc/download'){
      assert.equal(req.headers.get('Authorization'),'Bearer '+mockToken);
      return Response.json({downloadUrl:'https://storage.naver.com/video'});
    }
    if(url.hostname==='storage.naver.com'){
      assert.ok(!req.headers.has('Authorization'));
      return req.headers.has('range')?new Response('abc',{status:206,headers:{'content-range':'bytes 0-2/5','content-type':'video/mp4'}}):new Response('video',{headers:{'content-type':'video/mp4'}});
    }
    if(url.href==='https://open-api.mybox.naver.com/v1/drive/storage'){
      storageRequests++;
      assert.equal(req.method,'GET');
      return req.headers.get('Authorization')==='Bearer '+mockToken?Response.json({quotaBytes:4096,usedBytes:512}):new Response(null,{status:401});
    }
    if (url.href==='https://github.com/login/oauth/access_token'){
      const params=new URLSearchParams(await req.text());
      const code=params.get('code'),challenge=pending.get(code); pending.delete(code);
      assert.equal(params.get('client_id'),'demo');
      assert.equal(params.get('redirect_uri'),origin+'/auth/github/callback');
      assert.equal(createHash('sha256').update(params.get('code_verifier')).digest('base64url'),challenge);
      return Response.json({access_token:code});
    }
    if(url.href==='https://api.github.com/user')return Response.json(req.headers.get('Authorization')==='Bearer owner'?{id:123,login:'owner'}:{id:124,login:'visitor'});
    return new Response(null,{status:404});
  },
  serviceBindings:{ASSETS:async()=>new Response(null,{status:404})}
});
const get = (path, options) => mf.dispatchFetch('https://demo.example'+path, {redirect:'manual',...options});
try {
  const db = await mf.getD1Database('DB');
  for (const sql of readFileSync('drizzle/0000_right_mojo.sql','utf8').split('--> statement-breakpoint')) await db.prepare(sql.trim()).run();
  await db.prepare(readFileSync('drizzle/0001_image_chunks.sql','utf8')).run();
  for (const sql of readFileSync('drizzle/0002_admin_sessions.sql','utf8').split('--> statement-breakpoint')) await db.prepare(sql.trim()).run();
  const setupPath='/api/mybox-setup';
  const setupPage=await get(setupPath);
  assert.equal(setupPage.status,200);
  assert.equal(setupPage.headers.get('referrer-policy'),'same-origin');
  assert.match(await setupPage.text(),/form method="post"/);
  const submit=(source,body)=>get(setupPath,{method:'POST',headers:{origin:source,'content-type':'application/x-www-form-urlencoded'},body});
  const foreign=await submit('https://other.example','url=test');
  assert.equal(foreign.status,403);
  assert.match(await foreign.text(),/요청 출처/);
  assert.equal((await submit('null','url=test')).status,403);
  assert.equal((await submit(origin,'url='+'a'.repeat(8193))).status,413);
  const unknown=await submit(origin,'url='+encodeURIComponent('https://mybox.naver.com/share/list/viewer/test?shareKey=unknown'));
  assert.equal(unknown.status,400);
  assert.match(await unknown.text(),/포트폴리오 공유 폴더/);
  assert.equal(await db.prepare("SELECT name FROM sqlite_master WHERE name='mybox_catalog'").first(),null);
  const loginPage=await get('/admin'); assert((await loginPage.text()).includes('GitHub로 로그인'));
  const begin=async ()=>{
    const start=await get('/auth/github/start');assert.equal(start.status,303);
    const check=new URL(start.headers.get('location'));assert.equal(check.origin,origin);
    const cookie=start.headers.get('set-cookie').split(';')[0];
    return {check:check.pathname+check.search,cookie};
  };
  const loginA=await begin(),loginB=await begin();
  assert.notEqual(loginA.cookie.split('=')[0],loginB.cookie.split('=')[0]);
  const blocked=await get(loginA.check);
  assert.equal(blocked.status,400);assert.match(await blocked.text(),/로그인 쿠키/);
  const denied=await get('/auth/github/callback?error=access_denied');
  assert.match(await denied.text(),/승인이 취소/);
  const both=loginA.cookie+'; '+loginB.cookie;
  const flow=async (code,check,cookie)=>{
    const next=await get(check,{headers:{cookie}});assert.equal(next.status,303);
    const url=new URL(next.headers.get('location'));assert.equal(url.hostname,'github.com');
    assert.equal(url.searchParams.get('scope'),'');assert.equal(url.searchParams.get('code_challenge_method'),'S256');
    pending.set(code,url.searchParams.get('code_challenge'));
    const path='/auth/github/callback?code='+code+'&state='+url.searchParams.get('state');
    assert.equal((await get(path)).status,400);
    assert.equal((await get(path,{headers:{cookie:'__Host-hk_oauth=invalid'}})).status,400);
    return get(path,{headers:{cookie}});
  };
  assert.equal((await get('/auth/github/callback?code=orphan')).status,400);
  assert.equal((await flow('visitor',loginB.check,both)).status,403);
  const callback=await flow('owner',loginA.check,both);assert.equal(callback.status,303);
  const session=callback.headers.getSetCookie().find(line=>line.startsWith('__Host-hk_session='));
  assert(session.includes('HttpOnly') && session.includes('Secure'));
  owner={cookie:session.split(';')[0]};
  write={...owner,origin,'X-Portfolio-Editor':'1'};
  if (folder) {
    const s=JSON.parse(readFileSync(resolve(folder,'portfolio-backup.json')));
    await db.prepare('INSERT INTO portfolio_documents VALUES (?,?,?,?)').bind('main',JSON.stringify(s.data),s.revision,s.updatedAt).run();

    for (const m of s.media) {
      const bytes=readFileSync(resolve(folder,'media',m.id));
      for(let pos=0;pos<bytes.length;pos+=32768) await db.prepare('INSERT INTO portfolio_image_chunks VALUES (?,?,?)').bind(m.id,pos/32768,Array.from(bytes.subarray(pos,pos+32768))).run();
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
  const settings='/api/admin/mybox/connection';
  const manage=(action,token='',headers=write,expires='')=>get(settings,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({action,token,expires})});
  assert.equal((await get(settings)).status,401);
  assert.equal((await manage('connect',mockToken,{origin,'X-Portfolio-Editor':'1'})).status,401);
  assert.equal((await manage('connect',mockToken,{...write,origin:'https://example.org'})).status,403);
  assert.equal(storageRequests,0);
  const readStatus=async()=>await (await get(settings,{headers:owner})).json();
  assert.equal((await readStatus()).configured,false);
  const verified=await manage('connect',mockToken,write,'2099-01-01');
  assert.equal(verified.status,200);
  assert.equal(verified.headers.get('cache-control'),'no-store');
  const info=await verified.json();
  assert.equal(info.configured,true);assert.equal(info.expires,'2099-01-01');
  assert.ok(!JSON.stringify(info).includes(mockToken));
  const browse='/api/admin/mybox/browse';
  const listFolder=(folder,headers=write)=>get(browse,{method:'POST',headers,body:JSON.stringify({folder})});
  assert.equal((await listFolder('',{origin,'X-Portfolio-Editor':'1'})).status,401);
  assert.equal((await listFolder('../bad')).status,400);
  const rootList=await (await listFolder('')).json();
  assert.equal(rootList.next,'more');assert.deepEqual(rootList.items.map(i=>i.name),['작품']);
  const movieList=await (await listFolder('dir=')).json();
  assert.equal(movieList.items[0].name,'제품.mp4');
  assert.equal((await get(browse+'?id=abc',{headers:owner})).status,403);
  const videoPreview=await get(browse+'?id=abc',{headers:{...owner,'sec-fetch-site':'same-origin','sec-fetch-dest':'video',range:'bytes=0-2'}});
  assert.equal(videoPreview.status,206);assert.equal(await videoPreview.text(),'abc');
  const movie=await get('/api/admin/mybox/video',{method:'POST',headers:write,body:JSON.stringify({resource:'abc'})});
  assert.equal(await movie.text(),'video');
  if(!folder){
    const seed=(await (await get('/api/admin/content',{headers:owner})).json()).data;
    const demo={...seed,projects:[
      {id:'clip',published:true,myboxResource:'abc'},
      {id:'hidden',published:false,myboxResource:'abc'},
      {id:'switched',published:true,myboxResource:'abc',youtubeUrl:'https://youtu.be/cuBBdURkeQU'},
      {id:'legacy',published:true,youtubeUrl:'https://mybox.naver.com/share/list/viewer/test?shareKey=private-demo'}
    ]};
    await db.prepare('INSERT INTO portfolio_documents VALUES (?,?,?,?)').bind('main',JSON.stringify(demo),1,new Date().toISOString()).run();
    const visible=await (await get('/api/portfolio')).json();
    assert.equal(visible.projects.find(p=>p.id==='clip').myboxPlayback,true);
    assert.equal(visible.projects.find(p=>p.id==='legacy').myboxPlayback,true);
    assert(!JSON.stringify(visible).includes('myboxResource')&&!JSON.stringify(visible).includes('private-demo'));
    const play=(work,headers={})=>get('/api/play?work='+work,{headers});
    for(const work of ['hidden','missing','switched','abc'])assert.equal((await play(work)).status,404);
    assert.equal((await play('clip',{'sec-fetch-site':'cross-site'})).status,404);
    assert.equal((await play('clip',{range:'bytes=0-1,4-5'})).status,416);
    const whole=await play('clip');
    assert.equal(whole.status,200);assert.equal(whole.headers.get('content-type'),'video/mp4');
    assert.equal(whole.headers.get('content-disposition'),null);
    assert.equal(await whole.text(),'video');
    const fragment=await play('clip',{range:'bytes=0-2'});
    assert.equal(fragment.status,206);assert.equal(fragment.headers.get('content-range'),'bytes 0-2/5');
    assert.equal(await fragment.text(),'abc');
    await db.prepare("DELETE FROM portfolio_documents WHERE id='main'").run();
    assert.equal((await play('clip')).status,404);
  }
  const stored=()=>db.prepare('SELECT sealed FROM mybox_connection WHERE id=1').first('sealed');
  const ciphertext=await stored();assert.ok(ciphertext&&!ciphertext.includes(mockToken));
  assert.equal((await manage('check')).status,200);
  assert.equal((await manage('connect','bad-token')).status,422);
  assert.equal(await stored(),ciphertext);
  assert.equal((await manage('check')).status,200);
  assert.equal((await manage('connect',mockToken,write,'2020-01-01')).status,400);
  for(const endpoint of ['/admin','/api/admin/migration','/api/admin/content','/api/portfolio',settings]){
    const output=await (await get(endpoint,{headers:owner})).text();
    assert(!output.includes(mockToken)&&!output.includes(ciphertext),endpoint);
  }
  mockToken='test-MYBOX-connection-second';
  assert.equal((await manage('check')).status,422);
  assert.equal((await readStatus()).invalid,true);
  assert.equal((await manage('connect',mockToken)).status,200);
  assert.notEqual(await stored(),ciphertext);
  assert.equal((await manage('check')).status,200);
  assert.equal((await manage('disconnect')).status,200);
  assert.equal(await stored(),null);
  assert.equal((await readStatus()).configured,false);
  assert.equal((await manage('check')).status,400);
  const videoSource=headers=>get('/api/admin/mybox/video',{method:'POST',headers,body:JSON.stringify({viewer:'https://mybox.naver.com/share/list/viewer/abc?shareKey=invalid',token:'test-only'})});
  assert.equal((await videoSource({origin,'X-Portfolio-Editor':'1'})).status,401);
  assert.equal((await videoSource({...write,origin:'https://other.example'})).status,403);
  assert.equal((await videoSource(write)).status,400);
  const connectCatalog=headers=>get('/api/admin/mybox',{method:'POST',headers,body:'https://mybox.naver.com/share/list/viewer/test?shareKey=wrong'});
  assert.equal((await connectCatalog({origin,'X-Portfolio-Editor':'1'})).status,401);
  assert.equal((await connectCatalog({...write,origin:'https://other.example'})).status,403);
  assert.equal((await connectCatalog(write)).status,400);
  const backup = await get('/api/admin/migration',{headers:owner});
  assert.equal(backup.status,200);
  const snapshot=await backup.json(); assert.equal(snapshot.format,1);
  // Crossing a 256 KiB boundary, retrying a lost response and guarding a draft.
  const large=new Uint8Array(256*1024+5);
  large.set([255,216,255]);large[large.length-1]=73;
  const key=crypto.randomUUID();
  const part=(offset,body,headers=write)=>get('/api/admin/upload',{method:'POST',headers:{
    ...headers,'Content-Type':'image/jpeg','X-Upload-Key':key,'X-Upload-Size':String(large.length),'X-Upload-Offset':String(offset)
  },body});
  const start=large.slice(0,262144),tail=large.slice(262144);
  assert.equal((await part(0,start,{origin,'X-Portfolio-Editor':'1'})).status,401);
  assert.equal((await part(262144,tail)).status,409);
  assert.equal((await part(0,new Uint8Array(start.length))).status,415);
  assert.equal((await part(0,start)).status,202);
  assert.equal((await part(0,start)).status,202);
  const complete=await part(262144,tail);
  assert.equal(complete.status,201);
  const uploaded=(await complete.json()).src;
  assert.equal((await (await part(262144,tail)).json()).src,uploaded);
  assert.equal((await get(uploaded)).status,404);
  const full=await get('/api/admin'+uploaded,{headers:owner});
  assert.deepEqual(new Uint8Array(await full.arrayBuffer()),large);
  console.log('Segment retry, access control and byte comparison passed');
  const jpeg=new Uint8Array(8*1024*1024); jpeg.set([255,216,255]); jpeg[jpeg.length-1]=72;
  const upload=await get('/api/admin/upload',{method:'POST',headers:{...write,'Content-Type':'image/jpeg'},body:jpeg});
  assert.equal(upload.status,201);
  const {src}=await upload.json();
  assert.equal((await get(src)).status,404);
  const restored=await get('/api/admin'+src,{headers:owner}); assert.equal(restored.status,200); assert.deepEqual(new Uint8Array(await restored.arrayBuffer()),jpeg);
  snapshot.data.profile.bio='local restore QA';
  const colors={bg:'#ffffff',surface:'#f3f3f3',text:'#101010',muted:'#555555',accent:'#000000',end:'#363636'};
  const colorSave=(theme,headers=write)=>get('/api/admin/content',{method:'PUT',headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify({...snapshot,data:{...snapshot.data,profile:{...snapshot.data.profile,theme}}})});
  assert.equal((await colorSave(colors,{origin,'X-Portfolio-Editor':'1'})).status,401);
  assert.equal((await colorSave({...colors,bg:'</style><script>'})).status,400);
  snapshot.data.profile.theme=colors;
  const saved=await get('/api/admin/content',{method:'PUT',headers:{...write,'Content-Type':'application/json'},body:JSON.stringify(snapshot)});
  assert.equal(saved.status,200);
  const draft=await saved.json();
  assert.equal((await (await get('/api/portfolio')).json()).profile.bio,'local restore QA');
  // A previously cached thumbnail must become inaccessible immediately.
  const mini=await get('/api/admin/upload',{method:'POST',headers:{...write,'Content-Type':'image/jpeg'},body:jpeg.slice(0,100)});
  assert.equal(mini.status,201);
  const preview=(await mini.json()).src;

  const first=draft.data.projects[0];
  first.published=true;
  first.thumbnail=preview;
  const putDraft=content=>get('/api/admin/content',{method:'PUT',headers:{...write,'Content-Type':'application/json'},body:JSON.stringify(content)});
  draft.data.adminGroups=[{id:'internal',name:'internal-only-folder',parentId:null},{id:'sub',name:'subfolder',parentId:'internal'}];
  draft.data.projects.push({id:'empty-work-test',published:true,adminGroupId:'sub'});
  const longViewer='https://mybox.naver.com/share/list/viewer/item?shareKey=example&resourceKey='+'a'.repeat(7200)+'&orderKey=desc';
  draft.data.projects.push({id:'long-address',youtubeUrl:longViewer,published:true});
  draft.data.projects.push({id:'batch-private',published:false,title:'demo',myboxResource:'abc',autoImport:{source:'abc',filename:'demo.mp4',folder:'QA',analysis:{genre:'제품 홍보',references:[],shots:[{time:1.2,detail:'private-shot'}],note:'qa-note'}}});
  const publish=await putDraft(draft);
  assert.equal(publish.status,200);
  const updated=await publish.json();
  assert.equal(updated.data.projects.find(p=>p.id==='batch-private').autoImport.filename,'demo.mp4');
  assert.equal(updated.data.projects.find(p=>p.id==='batch-private').autoImport.analysis.shots[0].time,1.2);
  assert.equal((await get('/api/play?work=batch-private')).status,404);
  assert.equal((await get('/work/batch-private')).status,404);
  assert.ok(!(await (await get('/api/portfolio')).text()).includes('private-shot'));
  assert.ok(!(await (await get('/api/portfolio')).text()).includes('batch-private'));
  const reloaded=await (await get('/api/admin/content',{headers:owner})).json();
  assert.deepEqual(reloaded.data.profile.theme,colors);
  assert.deepEqual((await (await get('/api/portfolio')).json()).profile.theme,colors);
  for(const path of ['/','/gallery','/work/empty-work-test','/about','/inquiries']){
    const page=await get(path);
    assert.equal(page.status,200);
    const html=await page.text();
    assert.match(html,/<style id="portfolio-theme">html:root\{color-scheme:light;--bg:#ffffff;/,path);
    assert.ok(html.includes('--accent-end:#363636'),path);
  }
  assert(!(await (await get('/admin',{headers:owner})).text()).includes('<style id="portfolio-theme">'));
  assert.equal(reloaded.data.projects.find(p=>p.id==='long-address').youtubeUrl,longViewer);
  const publicLong=(await (await get('/api/portfolio')).json()).projects.find(p=>p.id==='long-address');
  assert.equal(publicLong.youtubeUrl,'');assert.equal(publicLong.myboxPlayback,true);
  const emptyWork=(await (await get('/api/portfolio')).json()).projects.find(p=>p.id==='empty-work-test');
  assert.deepEqual(reloaded.data.adminGroups,draft.data.adminGroups);
  assert.equal(reloaded.data.projects.find(p=>p.id==='empty-work-test').adminGroupId,'sub');
  assert.ok(!('adminGroupId' in emptyWork));
  assert.doesNotMatch(await (await get('/api/portfolio')).text(),/adminGroups|internal-only-folder|adminGroupId/);
  assert.equal(emptyWork.title,'제목 없는 작품');
  assert.equal(emptyWork.cover,'/assets/work-cover.svg');
  assert.ok((await (await get('/work/empty-work-test')).text()).includes('제목 없는 작품'));
  const firstImage=await get(preview);
  assert.equal(firstImage.status,200);
  assert.match(firstImage.headers.get('cache-control'),/no-cache/);
  assert.deepEqual(new Uint8Array(await firstImage.arrayBuffer()),jpeg.slice(0,100));
  const tag=firstImage.headers.get('etag');
  assert.ok(tag);
  const conditional={headers:{'If-None-Match':tag}};
  assert.equal((await get(preview,conditional)).status,304);
  assert.deepEqual(new Uint8Array(await (await get(preview)).arrayBuffer()),jpeg.slice(0,100));
  const adminImage=await get('/api/admin'+preview,{headers:owner});
  assert.match(adminImage.headers.get('cache-control'),/no-store/);
  assert.equal(adminImage.headers.get('etag'),null);

  updated.data.projects[0].published=false;
  assert.equal((await putDraft(updated)).status,200);
  assert.equal((await get(preview,conditional)).status,404);
  assert.equal((await get(preview)).status,404);
  // Storage inventory and removal must account for private references, age,
  // aborted edits, and *both* the binary chunks and the media rows.
  const storage='/api/admin/storage';
  const report=async()=>{const r=await get(storage+'?files=1',{headers:owner});assert.equal(r.status,200);return r.json();};
  const mediaId=path=>path.slice('/media/'.length);
  const cleanup=(revision,paths,headers=write)=>get(storage,{method:'POST',headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify({revision,ids:paths.map(mediaId)})});
  const inspect=async path=>{
    const row=await db.prepare('SELECT (SELECT COUNT(*) FROM portfolio_media WHERE id=?) AS files, (SELECT COUNT(*) FROM portfolio_image_chunks WHERE media_id=?) AS chunks')
      .bind(mediaId(path),mediaId(path)).first();
    return [row.files,row.chunks];
  };
  assert.equal((await get(storage)).status,401);
  const fresh=await report();
  assert.ok(fresh.protected.bytes>=large.length+jpeg.length);
  assert(!fresh.files.some(m=>[uploaded,src,preview].includes('/media/'+m.id)));
  assert.equal((await cleanup(fresh.revision,[src],{origin,'X-Portfolio-Editor':'1'})).status,401);
  assert.equal((await cleanup(fresh.revision,[src],{...write,origin:'https://other.example'})).status,403);
  assert.equal((await cleanup(fresh.revision,[src])).status,409);
  assert.equal((await cleanup(fresh.revision,[src,src])).status,400);
  assert.equal((await cleanup(fresh.revision,['/media/../../x.jpg'])).status,400);
  assert.deepEqual(await inspect(src),[1,256]);
  const age=async path=>db.prepare("UPDATE portfolio_media SET created_at='2024-01-01T00:00:00.000Z' WHERE id=?").bind(mediaId(path)).run();
  for(const path of [uploaded,src,preview])await age(path);
  const initialUsage=await report();
  assert(initialUsage.files.some(m=>m.id===mediaId(uploaded)));
  assert(initialUsage.files.some(m=>m.id===mediaId(src)));
  assert(!initialUsage.files.some(m=>m.id===mediaId(preview)));
  assert.equal(initialUsage.used.bytes+initialUsage.protected.bytes+initialUsage.unused.bytes,initialUsage.total.bytes);
  assert.deepEqual(await inspect(uploaded),[1,9]);
  assert.equal((await cleanup(fresh.revision,[src,preview])).status,409);
  assert.deepEqual(await inspect(src),[1,256]);
  const active=await (await get('/api/admin/content',{headers:owner})).json();
  active.data.projects.push({id:'cleanup-test',published:true,cover:uploaded,thumbnail:preview,images:[{src:uploaded,alt:'',caption:''}]});
  const attached=await putDraft(active);assert.equal(attached.status,200);
  const linked=await attached.json();
  assert.equal((await cleanup(fresh.revision,[src])).status,409);
  assert.equal((await cleanup(linked.revision,[uploaded])).status,409);
  const stale=structuredClone(linked);
  linked.data.projects=linked.data.projects.filter(p=>p.id!=='cleanup-test');
  const missing=structuredClone(linked);missing.data.projects[0].cover='/media/no-upload.jpg';
  assert.equal((await putDraft(missing)).status,422);
  assert.deepEqual(await inspect(uploaded),[1,9]);
  const gone=await putDraft(linked);assert.equal(gone.status,200);
  const afterDelete=await gone.json();
  assert.deepEqual(afterDelete.removedMedia,{count:1,bytes:large.byteLength});
  assert.deepEqual(await inspect(uploaded),[0,0]);
  assert.deepEqual(await inspect(preview),[1,1]); // private project thumbnail
  assert.equal((await putDraft(stale)).status,409);
  assert.equal((await get('/api/admin'+uploaded,{headers:owner})).status,404);
  const swept=await cleanup(afterDelete.revision,[src]);
  assert.equal(swept.status,200);
  assert.deepEqual(await swept.json(),{count:1,bytes:jpeg.length});
  assert.deepEqual(await inspect(src),[0,0]);
  assert.deepEqual(await inspect(preview),[1,1]);
  const again=await report();
  assert.equal(again.total.bytes,initialUsage.total.bytes-large.length-jpeg.length);
  assert.equal(again.unused.bytes,initialUsage.unused.bytes-large.length-jpeg.length);
  assert.equal((await cleanup(afterDelete.revision,[src])).status,409);
  console.log('Media inventory, shared private references, stale writes, and physical image cleanup passed');
  // Inquiry titles, contact information and replies stay off public pages.
  const board='/api/inquiries',inbox='/api/admin/inquiries';
  const boardPage=await get('/inquiries');
  assert.equal(boardPage.status,200);
  const boardHtml=await boardPage.text();
  assert.match(boardHtml,/문의 게시판/);
  assert.equal(boardHtml.match(/minlength="4" maxlength="4"/g)?.length,2);
  const postInquiry=(data,headers={origin,'X-Portfolio-Inquiry':'1'})=>get(board,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(data)});
  const manageInquiry=(data,headers=write)=>get(inbox,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(data)});
  assert.equal((await get(inbox)).status,401);
  assert.equal((await get(board+'?page=-1')).status,400);
  assert.equal((await (await get(board)).json()).total,0);
  const sample={action:'create',salt:'p4:'+crypto.randomUUID(),proof:'3a'.repeat(32),website:'',topic:'영상 제작',title:'private-heading',author:'private-name',contact:'hidden@example.com',message:'private-text <a>hello</a>'};
  const oldForm=(await (await get(inbox,{headers:owner})).json()).form;
  assert.equal(oldForm.template,'');assert.equal(oldForm.version,0);
  assert.match(oldForm.placeholder,/제작 목적/);
  const inquirySettings={action:'form',version:0,template:'영상 길이\n예산\n</textarea><img src=x>',placeholder:'작업에 대해 알려 주세요.'};
  assert.equal((await manageInquiry(inquirySettings,{origin,'X-Portfolio-Editor':'1'})).status,401);
  assert.equal((await manageInquiry(inquirySettings,{...write,origin:'https://another.example'})).status,403);
  assert.equal((await manageInquiry({...inquirySettings,template:'a'.repeat(1501)})).status,400);
  assert.equal((await manageInquiry({...inquirySettings,placeholder:'a'.repeat(301)})).status,400);
  assert.equal((await postInquiry(inquirySettings)).status,400);
  assert.equal((await manageInquiry(inquirySettings)).status,200);
  assert.equal((await manageInquiry(inquirySettings)).status,409);
  assert.deepEqual((await (await get(board)).json()).form,{template:inquirySettings.template,placeholder:inquirySettings.placeholder});
  assert(!(await (await get('/inquiries')).text()).includes('<img src=x>'));
  assert.equal((await postInquiry({...sample,message:inquirySettings.template+' '})).status,400);
  assert.equal((await postInquiry({...sample,salt:crypto.randomUUID()})).status,400);
  assert.equal((await postInquiry(sample,{origin:'https://another.example','X-Portfolio-Inquiry':'1'})).status,403);
  assert.equal((await postInquiry({...sample,password:'not-stored'})).status,400);
  assert.equal((await postInquiry({...sample,topic:'unknown'})).status,400);
  const createdInquiry=await postInquiry(sample);assert.equal(createdInquiry.status,201);
  const question=await createdInquiry.json();
  const listing=await (await get(board)).json();
  assert.equal(listing.total,1);
  assert.deepEqual(Object.keys(listing.items[0]).sort(),['answered','day','id','salt','topic']);
  const read={action:'open',id:question.id,proof:sample.proof};
  assert.equal((await postInquiry({...read,proof:'0'.repeat(64)})).status,403);
  const own=await postInquiry(read);assert.equal(own.status,200);
  assert.match(own.headers.get('cache-control'),/no-store/);
  const mine=await own.json();assert.equal(mine.author,sample.author);
  assert.ok(!('verifier' in mine)&&!('proof' in mine));
  const privateList=await (await get(inbox,{headers:owner})).json();
  assert.equal(privateList.items[0].message,sample.message);
  assert.equal(privateList.items[0].contact,sample.contact);
  assert(!JSON.stringify(privateList).includes(sample.proof)&&!('verifier' in privateList.items[0]));
  const storedInquiry=await db.prepare('SELECT * FROM portfolio_inquiries WHERE id=?').bind(question.id).first();
  assert(!JSON.stringify(storedInquiry).includes(sample.proof));
  const cleared=await manageInquiry({...inquirySettings,version:1,template:'',placeholder:''});
  assert.equal(cleared.status,200);assert.equal((await cleared.json()).form.version,2);
  assert.equal((await manageInquiry({...inquirySettings,version:1})).status,409);
  assert.deepEqual((await (await get(board)).json()).form,{template:'',placeholder:''});
  assert.equal((await (await postInquiry(read)).json()).message,sample.message);
  const answer={action:'reply',id:question.id,version:1,reply:'private-reply'};
  assert.equal((await manageInquiry(answer,{origin,'X-Portfolio-Editor':'1'})).status,401);
  assert.equal((await manageInquiry(answer,{...write,origin:'https://another.example'})).status,403);
  assert.equal((await manageInquiry(answer)).status,200);
  assert.equal((await manageInquiry(answer)).status,409);
  assert.equal((await (await postInquiry(read)).json()).reply,answer.reply);
  assert.equal((await (await get(board)).json()).items[0].answered,1);
  for(const path of [board,'/inquiries','/api/portfolio','/api/admin/migration']){
    const output=await (await get(path,{headers:owner})).text();
    for(const value of [answer.reply,sample.contact,sample.author,sample.title,'private-text',sample.proof,storedInquiry.verifier])assert(!output.includes(value),path);
  }
  assert.equal((await manageInquiry({action:'delete',id:question.id,version:2})).status,200);
  assert.equal((await postInquiry(read)).status,403);
  assert.equal((await (await get(board)).json()).total,0);
  // Simulate an installed board with an existing question and no settings table.
  const oldSalt=crypto.randomUUID(),oldProof='2e'.repeat(32);
  const oldVerifier=createHash('sha256').update('hk-inquiry-v1:'+oldSalt+':'+oldProof).digest('hex');
  await db.prepare("INSERT INTO portfolio_inquiries(salt,verifier,topic,title,author,contact,message,created_at) VALUES(?,?,'협업','old-title','me','','legacy-msg',?)")
    .bind(oldSalt,oldVerifier,new Date().toISOString()).run();
  await db.prepare('DROP TABLE inquiry_form').run();
  const oldBoard=await (await get(board)).json();
  assert.equal(oldBoard.items[0].salt,oldSalt);assert.equal(oldBoard.form.template,'');
  const oldRead={action:'open',id:oldBoard.items[0].id,proof:oldProof};
  assert.equal((await (await postInquiry(oldRead)).json()).message,'legacy-msg');
  await db.prepare("UPDATE inquiry_limits SET hits=8 WHERE bucket LIKE 'post:%'").run();
  assert.equal((await postInquiry(oldRead)).status,429);
  await db.prepare('UPDATE inquiry_limits SET hits=50').run();
  assert.equal((await postInquiry(read)).status,429);
  assert.equal((await postInquiry({...sample,salt:'p4:'+crypto.randomUUID()})).status,429);
  console.log('Inquiry form settings, access controls, replies, legacy posts, stale changes and request limits passed');
  assert.equal((await get('/auth/github/logout',{method:'POST',headers:{...owner,origin}})).status,303);
  assert.equal((await get('/api/admin/content',{headers:owner})).status,401);
  console.log('페이지, 공개 API, 관리자 접근 제어 및 지정한 백업의 상세 페이지·이미지 검증 완료');
} finally { await mf.dispose(); }
