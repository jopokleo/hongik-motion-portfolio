import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {portfolioSchema,publicPortfolio,imageRefs,youtubeId,sniffImage} from '../lib/domain.ts';
import {readPortfolio,savePortfolio,pinOwner,isPublicMedia,MissingMediaError} from '../lib/repository.ts';
import {validWriteOrigin} from '../lib/auth-policy.ts';
import {palettes,themeSchema,lowContrast,adjustContrast,contrast} from '../lib/site-theme.ts';

test('site presets have readable foregrounds and only accept six validated HEX colors',()=>{
  assert.ok(palettes.length>=5);
  assert.equal(contrast('#000000','#ffffff'),21);
  for(const {name,colors} of palettes){
    assert.deepEqual(themeSchema.parse(colors),colors);
    assert.deepEqual(lowContrast(colors),[],name);
    const weak={...colors,text:colors.bg,muted:colors.surface,accent:colors.bg};
    assert.ok(lowContrast(weak).includes('text'));
    const fixed=adjustContrast(weak);
    assert.equal(fixed.bg,colors.bg);
    assert.deepEqual(lowContrast(fixed),[]);
  }
  for(const bg of ['#fff','white','#123456;','</style>','#000000\n','url(/media/example)']){
    assert.equal(themeSchema.safeParse({...palettes[0].colors,bg}).success,false);
  }
});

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

function makeDb(){
  const sqlite=new DatabaseSync(':memory:');
  for(const migration of ['0000_right_mojo','0001_image_chunks']){
    sqlite.exec(readFileSync(new URL('../drizzle/'+migration+'.sql',import.meta.url),'utf8'));
  }
  return {sqlite,prepare(sql){
    const statement=sqlite.prepare(sql);
    let values=[];
    return {
      bind(...args){values=args;return this;},
      async first(){return statement.get(...values)||null;},
      async run(){
        if(sql.includes('RETURNING size')){
          const results=statement.all(...values);
          return {results,meta:{changes:results.length}};
        }
        const result=statement.run(...values);
        return {meta:{changes:Number(result.changes)}};
      },
    };
  },async batch(statements){
    sqlite.exec('BEGIN');
    try{const results=[];for(const s of statements)results.push(await s.run());sqlite.exec('COMMIT');return results;}
    catch(e){sqlite.exec('ROLLBACK');throw e;}
  }};
}
function uploads(db,ids){
  for(const id of ids){
    db.sqlite.prepare("INSERT INTO portfolio_media VALUES(?, 'owner', ?, 'image/webp', 3, '2025-01-01')").run(id,id);
    db.sqlite.prepare('INSERT INTO portfolio_image_chunks VALUES(?,0,?)').run(id,new Uint8Array([1,2,3]));
  }
}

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
    uploads(db,['public.png','private.png','public-gallery.png']);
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
    const visible=publicPortfolio(portfolioSchema.parse(saved));
    assert.ok(!JSON.stringify(visible).includes(viewer));
    assert.equal(visible.projects.find(item=>item.id===p.id).myboxPlayback,true);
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
    uploads(db,['frame.png']);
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

import {chooseCover,filterPhotos,movePhoto,replacePhoto} from '../lib/project-photos.ts';
import {sourceId,downloadSource} from '../lib/mybox-video.ts';
test('reselect cover, reorder, multi-remove, replace and save existing photos',async()=>{
  const db=makeDb();
  try{
    const {data}=await readPortfolio(db);
    const images=Array.from({length:6},(_,i)=>({src:'/media/photo-'+i+'.webp',alt:'image '+i,caption:'caption '+i}));
    const work={...data.projects[0],images,cover:images[0].src,thumbnail:'/media/mini.webp',published:true};
    const chosen={...work,...chooseCover(images[4])};
    assert.equal(chosen.thumbnail,undefined);
    assert.equal(chosen.cover,images[4].src);
    assert.equal(movePhoto(images,4,1)[1].src,chosen.cover);
    assert.equal(images[1].alt,'image 1');
    const fewer=filterPhotos(chosen,[0,2,4]);
    assert.deepEqual(fewer.images.map(p=>p.alt),['image 1','image 3','image 5']);
    assert.equal(fewer.cover,images[1].src);
    const next=replacePhoto(fewer,0,'/media/updated.webp');
    assert.equal(next.cover,'/media/updated.webp');
    assert.equal(next.images[0].caption,'caption 1');
    assert.equal(filterPhotos(next,[0,1,2]).cover,'');
    assert.equal(filterPhotos(next,[1],true).images[0].src,images[3].src);
    const separate={...work,cover:'/media/other.webp'};
    assert.equal(filterPhotos(separate,[0,1]).cover,separate.cover);
    uploads(db,['updated.webp','photo-3.webp','photo-5.webp']);
    data.projects[0]=next;
    await savePortfolio(db,portfolioSchema.parse(data),0);
    const saved=(await readPortfolio(db)).data.projects[0];
    assert.equal(saved.cover,next.cover);
    assert.equal(saved.youtubeUrl,work.youtubeUrl);
    assert.deepEqual(saved.images,next.images);
  }finally{db.sqlite.close();}
});
test('MYBOX extraction restricts the file and only sends credentials to the API',async()=>{
  const cat={owner:'owner',share:'demo',group:'1234',list:{'123456':'987'}};
  const url='https://mybox.naver.com/share/list/viewer/'+btoa('owner|123456|F|1234')+'?shareKey=demo';
  const id=sourceId(url,cat);
  assert.equal(atob(id),'owner|123456|F|0');
  assert.equal(sourceId(url+'2',cat),null);
  assert.equal(sourceId(url+'&resourceKey='+btoa('owner|123|D|1234'),cat),null);
  let count=0;
  const result=await downloadSource(id,'testing-only',async (link,init)=>{
    assert.equal(init.redirect,'manual');
    if(!count++){assert.equal(new URL(link).hostname,'open-api.mybox.naver.com');assert.equal(init.headers.Authorization,'Bearer testing-only');return Response.json({downloadUrl:'https://storage.mybox.naver.com/video'});}
    assert.equal(init.headers,undefined);
    return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'video/mp4'}});
  });
  assert.equal(count,2);assert.equal((await result.arrayBuffer()).byteLength,3);
  await assert.rejects(downloadSource(id,'test',async()=>Response.json({downloadUrl:'https://naver.com.invalid/video'})),/storage/);
});

import {workDescription,newWorkVisibility} from '../lib/domain.ts';
test('new works are public by default and descriptions preserve both legacy fields',()=>{
  assert.deepEqual(newWorkVisibility,{published:true,featured:false,sample:false});
  assert.equal(workDescription({summary:'한 줄',overview:'상세 내용'}),'한 줄\n\n상세 내용');
  assert.equal(workDescription({summary:'한 줄',overview:'한\n줄 소개'}),'한\n줄 소개');
  assert.equal(workDescription({summary:'소개'}),'소개');
  assert.equal(workDescription({overview:'설명\n'}),'설명\n');
  assert.equal(workDescription({summary:'a'.repeat(2000),overview:'b'.repeat(20000)}).length,22002);
});

import {makeDrafts,newVideos} from '../lib/mybox-batch.ts';
test('folder import saves private filename drafts, keeps provenance and skips edited, shared and manual duplicates',async()=>{
  const db=makeDb();
  try{
    const {data}=await readPortfolio(db);
    const pick=(id,name='광고.v2.MP4')=>({id,name,folderName:'작업폴더'});
    const shared=btoa('kim|1111111111111111111|F|1234');
    const mine=btoa('kim|1111111111111111111|F|0');
    const manual={...data.projects[0],youtubeUrl:'https://mybox.naver.com/share/list/viewer/'+shared+'?shareKey=demo'};
    const batch=makeDrafts([manual],[pick(mine),pick('abc'),pick('abc'),pick('def')]);
    assert.equal(batch.length,2);assert.equal(batch[0].title,'광고.v2');
    assert.ok(batch.every(p=>!p.published&&!p.featured&&!p.sample));
    assert.equal(newVideos(batch,[pick('abc')]).length,0);
    data.projects=[manual,...batch];
    assert.equal(publicPortfolio(data).projects.some(p=>p.id===batch[0].id),false);
    batch[0].title='수정됨';batch[0].published=true;batch[0].myboxResource=undefined;
    await savePortfolio(db,portfolioSchema.parse(data),0);
    const result=(await readPortfolio(db)).data;
    assert.equal(result.projects[1].autoImport.filename,'광고.v2.MP4');
    assert.equal(newVideos(result.projects,[pick('abc','renamed.mp4')]).length,0);
    assert.ok(!JSON.stringify(publicPortfolio(result)).includes('작업폴더'));
    assert.throws(()=>makeDrafts(Array(500).fill(manual),[pick('next')]),/500/);
  }finally{db.sqlite.close();}
});

test('deleting works atomically removes only their last image references and all chunks',async()=>{
  const db=makeDb();
  try{
    const {data}=await readPortfolio(db);
    const keys=['unused','cover','thumb','gallery','shared','reused','private'];
    uploads(db,keys.map(k=>k+'.webp'));
    db.sqlite.prepare("INSERT INTO portfolio_image_chunks VALUES('gallery.webp',1,?)").run(new Uint8Array([2]));
    const image=key=>({src:'/media/'+key+'.webp',alt:'',caption:''});
    const initial=portfolioSchema.parse({...data,projects:[
      {id:'a',cover:image('cover').src,thumbnail:image('thumb').src,images:['cover','gallery','shared','reused'].map(image),published:true},
      {id:'b',images:['gallery','private'].map(image),myboxResource:'abc'},
      {id:'c',published:false,thumbnail:image('shared').src,cover:image('private').src},
    ]});
    await savePortfolio(db,initial,0);
    const next={...initial,projects:[initial.projects[2],{...initial.projects[0],id:'d',cover:image('reused').src,thumbnail:undefined,images:[]}]};
    const result=await savePortfolio(db,next,1);
    assert.deepEqual(result.removedMedia,{count:3,bytes:9});
    for(const [table,field] of [['portfolio_media','id'],['portfolio_image_chunks','media_id']]){
      const actual=db.sqlite.prepare('SELECT '+field+' AS id FROM '+table+' ORDER BY id').all().map(r=>r.id);
      assert.deepEqual(actual,['private.webp','reused.webp','shared.webp','unused.webp']);
    }
    const last=await savePortfolio(db,{...next,projects:[]},2);
    assert.deepEqual(last.removedMedia,{count:3,bytes:9});
  }finally{db.sqlite.close();}
});

test('cleanup rolls back on failed writes and ignores edits that only detach a photo',async()=>{
  const db=makeDb();
  try{
    uploads(db,['still.webp','keep.webp']);
    const {data}=await readPortfolio(db);
    const base=portfolioSchema.parse({...data,projects:[{id:'a',cover:'/media/still.webp'},{id:'b',thumbnail:'/media/keep.webp'}]});
    await savePortfolio(db,base,0);
    const changed=structuredClone(base);changed.projects[0].cover='';
    assert.equal((await savePortfolio(db,changed,1)).removedMedia.count,0);
    const empty={...base,projects:[]};
    assert.equal(await savePortfolio(db,empty,1),null);
    const missing=portfolioSchema.parse({...data,projects:[{id:'other',cover:'/media/missing.jpg'}]});
    await assert.rejects(savePortfolio(db,missing,2),MissingMediaError);
    db.sqlite.exec("CREATE TRIGGER stop_write BEFORE UPDATE ON portfolio_documents BEGIN SELECT RAISE(ABORT, 'write failed'); END;");
    await assert.rejects(savePortfolio(db,empty,2),/write failed/);
    assert.equal((await readPortfolio(db)).revision,2);
    assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM portfolio_media').get().n,2);
    assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM portfolio_image_chunks').get().n,2);
  }finally{db.sqlite.close();}
});

test('a concurrent save after the deletion plan protects the newly shared image',async()=>{
  const db=makeDb();
  try{
    uploads(db,['pic.webp']);
    const {data}=await readPortfolio(db);
    const base=portfolioSchema.parse({...data,projects:[{id:'a',cover:'/media/pic.webp'}]});
    await savePortfolio(db,base,0);
    const concurrent={...db,async batch(sql){
      await savePortfolio(db,{...base,projects:[...base.projects,{...base.projects[0],id:'b'}]},1);
      return db.batch(sql);
    }};
    assert.equal(await savePortfolio(concurrent,{...base,projects:[]},1),null);
    assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM portfolio_image_chunks').get().n,1);
    assert.equal((await readPortfolio(db)).data.projects.length,2);
  }finally{db.sqlite.close();}
});
