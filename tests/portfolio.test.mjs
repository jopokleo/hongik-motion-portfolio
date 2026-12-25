import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {portfolioSchema,publicPortfolio,imageRefs,youtubeId,sniffImage} from '../lib/domain.ts';
import {readPortfolio,savePortfolio,pinOwner,isPublicMedia} from '../lib/repository.ts';
import {validWriteOrigin} from '../lib/auth-policy.ts';

test('career details preserve multiline text on save and public read',async()=>{
  const db=makeDb();
  try{
    const {data}=await readPortfolio(db);
    assert.equal(data.profile.careerDetails,'');
    const career='회사 · 기간\n직무\n프로젝트 A\n담당 업무\n사용 도구\n제작 과정\n성과 <설명>';
    data.profile.careerDetails=career;
    await savePortfolio(db,portfolioSchema.parse(data),0);
    assert.equal(publicPortfolio((await readPortfolio(db)).data).profile.careerDetails,career);
  }finally{db.sqlite.close();}
});

function makeDb(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../drizzle/0000_right_mojo.sql',import.meta.url),'utf8'));return {sqlite,prepare(sql){const statement=sqlite.prepare(sql);let values=[];return {bind(...args){values=args;return this;},async first(){return statement.get(...values)||null;},async run(){const result=statement.run(...values);return {meta:{changes:Number(result.changes)}};}};},async batch(statements){sqlite.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.run());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};}
test('legacy home profiles gain defaults and edited or hidden hero fields persist',async()=>{
  const db=makeDb();
  try{
    const legacy=(await readPortfolio(db)).data;
    for(const key of ['heroEyebrow','heroButtonLabel','heroDisciplines'])delete legacy.profile[key];
    await savePortfolio(db,legacy,0);
    const {data}=await readPortfolio(db);
    assert.equal(data.profile.heroEyebrow,'MOTION DESIGN & 3D VISUALS');
    assert.deepEqual(data.profile.heroDisciplines,['홍보영상','3D','교육영상']);
    Object.assign(data.profile,{heroEyebrow:'VIDEO & CGI',heroTitle1:'새 제목',heroTitle2:'두 번째 줄',heroDescription:'첫 문장\n두 번째 문장',heroButtonLabel:'작품 감상',heroDisciplines:['제품 영상','3D'],heroYoutubeUrl:'https://youtu.be/ABCDEFGHIJK'});
    await savePortfolio(db,data,1);
    assert.deepEqual(publicPortfolio((await readPortfolio(db)).data).profile,data.profile);
    Object.assign(data.profile,{heroEyebrow:'',heroButtonLabel:'',heroDisciplines:[]});
    await savePortfolio(db,data,2);
    const reloaded=(await readPortfolio(db)).data.profile;
    assert.equal(reloaded.heroButtonLabel,'');assert.equal(reloaded.heroEyebrow,'');assert.deepEqual(reloaded.heroDisciplines,[]);
  }finally{db.sqlite.close();}
});
test('seed survives empty database; saved edits persist and stale revisions cannot overwrite',async()=>{const db=makeDb();const first=await readPortfolio(db);assert.equal(first.data.projects.length,3);assert.equal(first.revision,0);first.data.profile.name='수정한 이름';const saved=await savePortfolio(db,first.data,0);assert.equal(saved.revision,1);assert.equal((await readPortfolio(db)).data.profile.name,'수정한 이름');const stale=structuredClone(first.data);stale.profile.name='오래된 내용';assert.equal(await savePortfolio(db,stale,0),null);assert.equal((await readPortfolio(db)).data.profile.name,'수정한 이름');db.sqlite.close();});
test('pinned owner cannot be replaced by a different site identity',async()=>{const db=makeDb();assert.equal(await pinOwner(db,'site-owner'),true);assert.equal(await pinOwner(db,'another-user'),false);assert.equal(await pinOwner(db,'site-owner'),true);db.sqlite.close();});
test('write origin and custom editor header are both required',()=>{const u='https://hongik-motion-portfolio.jopokleo.chatgpt.site/api/admin/content';assert.equal(validWriteOrigin(u,new URL(u).origin,'1'),true);assert.equal(validWriteOrigin(u,'https://evil.example','1'),false);assert.equal(validWriteOrigin(u,null,'1'),false);assert.equal(validWriteOrigin(u,new URL(u).origin,null),false);assert.equal(validWriteOrigin(u,'null','1'),false);});
test('public data excludes hidden works and hidden image references',async()=>{const db=makeDb();const {data}=await readPortfolio(db);data.projects[0].published=false;data.projects[0].cover='/media/hidden.png';assert.equal(publicPortfolio(data).projects.length,2);assert.equal(imageRefs(data,true).has('/media/hidden.png'),false);assert.equal(imageRefs(data).has('/media/hidden.png'),true);db.sqlite.close();});
test('published media lookup avoids exposing images from unpublished works',async()=>{
  const db=makeDb();
  try{
    const {data}=await readPortfolio(db);
    data.projects[0].cover='/media/public.png';
    data.projects[1].published=false;
    data.projects[1].cover='/media/private.png';
    data.projects[2].images.push({src:'/media/public-gallery.png',alt:'',caption:''});
    await savePortfolio(db,portfolioSchema.parse(data),0);
    assert.equal(await isPublicMedia(db,'/media/public.png'),true);
    assert.equal(await isPublicMedia(db,'/media/public-gallery.png'),true);
    assert.equal(await isPublicMedia(db,'/media/private.png'),false);
    assert.equal(await isPublicMedia(db,'/media/not-referenced.png'),false);
  }finally{db.sqlite.close();}
});
test('invalid category parents, cycles, removed referenced categories, duplicate work IDs rejected',async()=>{const db=makeDb();const {data}=await readPortfolio(db);const a=structuredClone(data);a.categories[0].parentId=a.categories[0].id;assert.equal(portfolioSchema.safeParse(a).success,false);const b=structuredClone(data);b.categories=b.categories.filter(c=>c.id!=='promo');assert.equal(portfolioSchema.safeParse(b).success,false);const c=structuredClone(data);c.projects[1].id=c.projects[0].id;assert.equal(portfolioSchema.safeParse(c).success,false);const d=structuredClone(data);d.categories.push({id:'child',label:'하위',order:1,parentId:'3d'},{id:'grandchild',label:'손자',order:2,parentId:'child'});assert.equal(portfolioSchema.safeParse(d).success,false);db.sqlite.close();});
test('new child category and photo removal persist; deletion removes work',async()=>{const db=makeDb();const {data}=await readPortfolio(db);data.categories.push({id:'product-rendering',label:'제품 렌더링',parentId:'3d',order:8});data.projects[0].categories=['product-rendering'];data.projects[0].images=[];data.projects.pop();assert.equal(portfolioSchema.safeParse(data).success,true);await savePortfolio(db,data,0);const loaded=(await readPortfolio(db)).data;assert.equal(loaded.projects.length,2);assert.equal(loaded.projects[0].images.length,0);assert.equal(loaded.projects[0].categories[0],'product-rendering');db.sqlite.close();});
test('YouTube parser allows expected sources and rejects lookalike hosts',()=>{const id='ABCDEFGHIJK';for(const url of [id,`https://youtu.be/${id}`,`https://www.youtube.com/watch?v=${id}`,`https://youtube.com/shorts/${id}`])assert.equal(youtubeId(url),id);for(const url of ['javascript:alert(1)',`https://youtube.com.evil.test/watch?v=${id}`,`https://evil.youtube.com/watch?v=${id}`])assert.equal(youtubeId(url),null);});
test('image upload accepts supported magic bytes and rejects SVG or arbitrary text',()=>{assert.deepEqual(sniffImage(Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0])),{mime:'image/png',ext:'png'});assert.equal(sniffImage(new TextEncoder().encode('<svg><script>bad()</script></svg>')),null);assert.equal(sniffImage(new TextEncoder().encode('plain malicious payload')),null);});

test('MYBOX viewer stays private in drafts and can be replaced with YouTube',async()=>{
  const db=makeDb();
  try {
    const {data}=await readPortfolio(db);
    const p=data.projects[0];
    const viewer='https://mybox.naver.com/share/list/viewer/abc123?shareKey=example&time=1';
    for(const url of ['https://naver.me/example',viewer.replace('/viewer/abc123',''),viewer.replace('.com','.com.example.org'),viewer.replace('https:','http:'),viewer.split('?')[0]]){
      p.youtubeUrl=url;
      assert.equal(portfolioSchema.safeParse(data).success,false);
    }
    p.youtubeUrl=viewer;
    p.published=false;
    await savePortfolio(db,portfolioSchema.parse(data),0);
    const saved=(await readPortfolio(db)).data;
    assert.equal(saved.projects[0].youtubeUrl,viewer);
    assert.ok(!JSON.stringify(publicPortfolio(saved)).includes(viewer));
    saved.projects[0].published=true;
    saved.projects[0].cover='assets/images/test.webp';
    assert.ok(JSON.stringify(publicPortfolio(portfolioSchema.parse(saved))).includes(viewer));
    saved.projects[0].youtubeUrl='https://youtu.be/ABCDEFGHIJK';
    await savePortfolio(db,portfolioSchema.parse(saved),1);
    const updated=(await readPortfolio(db)).data.projects[0];
    assert.equal(updated.id,p.id);
    assert.equal(youtubeId(updated.youtubeUrl),'ABCDEFGHIJK');
  } finally {db.sqlite.close();}
});

import {sharedVideo} from '../lib/mybox.ts';
test('MYBOX maps exact owner, folder and file without rounding long IDs or exposing personal parameters',()=>{
  const file='3472000000000000001',folder='3472000000000000002';
  const catalog={owner:'demo',group:'12345678',share:'example',list:{[file]:folder}};
  const personal=(id=file,parent=folder,owner='demo')=>'https://mybox.naver.com/main/web/my/viewer?'+new URLSearchParams({
    fileId:id+':123',fileResourceKey:btoa(owner+'|'+id+'|F|0'),resourceKey:btoa(owner+'|'+parent+'|D|0'),editable:'true'
  });
  const link=sharedVideo(personal(),catalog);
  const u=new URL(link);
  assert.equal(u.pathname,'/share/list/viewer/'+btoa('demo|'+file+'|F|12345678'));
  assert.equal(u.searchParams.get('resourceKey'),btoa('demo|'+folder+'|D|12345678'));
  assert.equal(u.searchParams.get('shareKey'),'example');
  assert(!u.searchParams.has('editable'));
  for(const input of [personal(folder),personal(file,file),personal(file,folder,'other'),personal().replace(file,folder),personal().replace('.com','.com.example'),link,'invalid'])assert.equal(sharedVideo(input,catalog),'');
  assert.equal(sharedVideo(personal(),null),'');
});

test('empty works save as drafts or publish with display-only defaults',async()=>{
  const db=makeDb();
  try {
    const {data}=await readPortfolio(db);
    const minimal=portfolioSchema.parse({...data,categories:[],projects:[
      {id:'draft-only'}, {id:'blank',published:true},
      {id:'link-only',published:true,youtubeUrl:'https://mybox.naver.com/share/list/viewer/abc?shareKey=example'},
      {id:'image-only',published:true,images:[{src:'/media/frame.png',alt:'',caption:''}]}
    ]});
    await savePortfolio(db,minimal,0);
    const saved=(await readPortfolio(db)).data;
    const publicWorks=publicPortfolio(saved).projects;
    assert.deepEqual(publicWorks.map(p=>p.id),['blank','link-only','image-only']);
    assert.equal(publicWorks[0].title,'제목 없는 작품');
    assert.equal(publicWorks[1].cover,'/assets/work-cover.svg');
    assert.equal(publicWorks[2].cover,'/media/frame.png');
    assert.equal(saved.projects[1].title,'');
    assert.equal(saved.projects[1].cover,'');
    assert.deepEqual(saved.projects[1].categories,[]);
    assert(!portfolioSchema.safeParse({...saved,projects:[{id:'bad',youtubeUrl:'javascript:alert(1)'}]}).success);
  } finally {db.sqlite.close();}
});

import {cleanVideoAddress,myboxVideo,videoAddressLimit} from '../lib/domain.ts';
test('MYBOX long links preserve the final query parameter and fail visibly above the limit',()=>{
  const start='https://mybox.naver.com/share/list/viewer/abc?shareKey=demo&resourceKey=';
  const end='&fileId=123%3A456&orderKey=desc';
  const link=start+'a'.repeat(videoAddressLimit-start.length-end.length)+end;
  assert.equal(cleanVideoAddress(' '+link.slice(0,1000)+'\r\n  '+link.slice(1000)+' '),link);
  assert.equal(myboxVideo(link),true);
  assert.equal(myboxVideo(link+'x'),false);
  assert.equal(cleanVideoAddress(start+'x\\&fileId=123%3A456&amp;orderKey=desc'),start+'x'+end);
});
