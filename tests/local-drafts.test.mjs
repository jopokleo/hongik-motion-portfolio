import test from 'node:test';
import assert from 'node:assert/strict';
import {projectSchema,publicPortfolio,workDescription} from '../lib/domain.ts';
import {emptyDrafts,makeDrafts,newVideos,withDraftText} from '../lib/mybox-batch.ts';
import {similarExamples,repeatsExample} from '../lib/draft-content.ts';
import {runStep} from '../lib/draft-writer.ts';

const item={id:'abc',name:'fixture_v2.mp4',folderName:'private-folder'};
const categories=[{id:'promo',label:'홍보영상',order:0,parentId:null}];
const observations={genre:'제품 홍보',subject:'고정 장치',shots:[
  {frame:2,detail:'본체와 손잡이가 위에서 보입니다.'},{frame:5,detail:'손잡이가 오른쪽으로 돌아갑니다.'},
],note:'기능 이름 확인'};
const writing={title:'고정 장치 | 제품 홍보영상',subtitle:'손잡이의 움직임',labels:['홍보영상'],
  summary:'고정 장치의 사용 순서를 소개하는 영상입니다.',overview:'먼저 본체의 모양을 보여줍니다. 이어 손잡이를 돌리는 동작을 가까이에서 보여줍니다.'};
const analysis={genre:observations.genre,shots:[{time:1.23,detail:'내부 검토 전용'}],references:['참고용 공개작'],note:'비공개 메모'};
const draft={analysis,writing};
const make=(id,opts={})=>projectSchema.parse({id,published:true,title:'제품 영상',overview:'작은 부품과 본체가 맞닿는 위치를 크게 잡아 작업 순서를 설명합니다.',...opts});

test('the local writer uses frames only in the first pass and limits editable fields',async()=>{
  const requests=[];
  const run=async prompt=>{
    requests.push(prompt);
    return JSON.stringify(requests.length===1?{...observations,shots:[...observations.shots].reverse()}:
      {...writing,published:true,myboxResource:'bad',roles:['촬영'],labels:['홍보영상','무효','홍보영상']});
  };
  const first=await runStep({step:'observe',filename:item.name,image:'local-image'},run);
  assert.deepEqual(first,observations);
  const second=await runStep({step:'write',observations:first,examples:['reference intro'],labels:['홍보영상']},run);
  assert.deepEqual(second,writing);
  assert.equal(requests[0].image,'local-image');
  assert.match(requests[0].text,/fixture_v2.mp4/);
  assert.equal(requests[0].format.properties.shots.items.properties.frame.maximum,6);
  assert.match(requests[0].system,/1~6번/);
  assert.ok(!('image' in requests[1])&&!requests[1].text.includes(item.name));
  assert.match(requests[1].text,/reference intro/);
  assert.match(requests[1].text,/손잡이/);
  assert.ok(!JSON.stringify(requests).includes('private-folder'));
});

test('bad output, empty evidence, invalid shot indices and copying fail closed',async()=>{
  for(const data of [null,'bad',{}, {...observations,shots:[]},{...observations,shots:observations.shots.map(s=>({...s,frame:7}))},
      {...observations,shots:[observations.shots[0],observations.shots[0]]}]){
    assert.equal(await runStep({step:'observe',filename:item.name,image:'x'},async()=>JSON.stringify(data)),null);
  }
  for(const result of [writing,{...writing,title:'<img src=x>'},{...writing,overview:'https://example.org/'}])
    assert.equal(await runStep({step:'write',observations,examples:[writing.overview],labels:[]},async()=>JSON.stringify(result)),null);
  assert.equal(repeatsExample(writing,[writing.overview.replaceAll(' ','')]),true);
});

test('references match genre, omit private or sample projects and strip links',()=>{
  const source=make('one',{overview:'본체 옆으로 손잡이가 회전하는 동작과 고정 상태를 자세히 비교합니다. https://example.org/'});
  const projects=[make('sample',{sample:true}),make('hidden',{published:false}),make('other',{title:'강의',overview:'교육 자료의 차례에 맞춰 실습 방법과 진행 과정을 소개합니다.'}),source,make('two'),make('repeat')];
  const refs=similarExamples(projects,categories,observations);
  assert.equal(refs.length,2);assert.ok(refs.every(r=>r.title==='제품 영상'));
  assert.ok(!JSON.stringify(refs).includes('https:'));
  assert.deepEqual(similarExamples(projects.slice(0,3),categories,observations),[]);
});

test('new drafts keep source and evidence private and never invent credits',()=>{
  const {project,projects}=withDraftText([],categories,item,draft);
  assert.ok(!project.published&&!project.featured&&!project.sample);
  assert.deepEqual(project.categories,['promo']);
  assert.deepEqual(project.roles,[]);assert.deepEqual(project.tools,[]);assert.equal(project.year,'');
  assert.equal(workDescription(project),writing.summary+'\n\n'+writing.overview);
  assert.equal(publicPortfolio({projects,categories,profile:{}}).projects.length,0);
  assert.equal(newVideos(projects,[item]).length,0);
  assert.throws(()=>withDraftText(projects,categories,item,draft));
  const publicText=JSON.stringify(publicPortfolio({projects:[{...project,published:true}],categories,profile:{}}));
  for(const privateValue of [item.name,item.folderName,'내부 검토 전용','비공개 메모','참고용 공개작','autoImport','myboxResource'])assert.ok(!publicText.includes(privateValue));
});

test('only eligible empty private imports can be enriched, with edits kept in place',()=>{
  const [work]=makeDrafts([],[item]);
  const edited={...work,title:'직접 수정',subtitle:'내 부제',categories:['manual'],roles:['연출'],year:'2024'};
  const [target]=emptyDrafts([edited],[item,item]);assert.equal(target.existing,work.id);
  const {project,projects}=withDraftText([edited],categories,target,draft);
  assert.equal(projects.length,1);assert.equal(project.id,work.id);
  for(const key of ['title','subtitle','categories','roles','year'])assert.deepEqual(project[key],edited[key]);
  assert.equal(emptyDrafts(projects,[item]).length,0);
  for(const change of [{published:true},{summary:'소개 있음'},{overview:'설명 있음'},{myboxResource:'other'},
      {featured:true},{sample:true},{autoImport:undefined},{youtubeUrl:'https://youtu.be/abcdefghijk'}]){
    const existing=[{...work,...change}];
    assert.equal(emptyDrafts(existing,[item]).length,0);
    assert.throws(()=>withDraftText(existing,categories,target,draft));
  }
});

import {localWriter,LocalError} from '../app/admin/local-writer.ts';
const localInfo={details:{format:'gguf'},capabilities:['vision','completion']};
const localStatus={cloud:{disabled:true}};

test('no image reaches the network if cloud mode is on, the model is remote or the local service is missing',async t=>{
  for(const [status,info] of [[{},localInfo],[{cloud:{disabled:false}},localInfo],[localStatus,{...localInfo,remote_host:'https://example.org'}],[localStatus,{...localInfo,capabilities:['completion']}],[localStatus,null]]){
    const calls=[];
    const stub=t.mock.method(globalThis,'fetch',async(url,opts)=>{
      calls.push([url,opts.body]);
      if(!info)throw new TypeError('offline');
      return Response.json(url.endsWith('status')?status:info);
    });
    await assert.rejects(localWriter(new AbortController().signal,()=>{}),LocalError);
    assert.ok(calls.every(([url,body])=>/^http:\/\/127\.0\.0\.1:11439\/api\/(status|show)$/.test(url)&&!body?.includes('images')));
    stub.mock.restore();
  }
});

test('the local transport disallows redirects, credentials, remote models and rechecks cloud mode on every pass',async t=>{
  let enabled=false;
  const chats=[];
  const stub=t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert.equal(new URL(url).origin,'http://127.0.0.1:11439');
    assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');assert.equal(opts.referrerPolicy,'no-referrer');
    if(url.endsWith('/status'))return Response.json({cloud:{disabled:!enabled}});
    const body=JSON.parse(opts.body);assert.equal(body.model,'qwen3.5:9b:local');
    if(url.endsWith('/show'))return Response.json(localInfo);
    chats.push(body);
    return Response.json({message:{content:JSON.stringify(chats.length===1?observations:writing)}});
  });
  const local=await localWriter(new AbortController().signal,()=>{});
  const input={step:'observe',image:'data:image/jpeg;base64,/9j/test',filename:'sample.mp4'};
  const seen=await runStep(input,local);assert.deepEqual(seen,observations);
  await runStep({step:'write',observations:seen,labels:['홍보영상'],examples:[]},local);
  assert.deepEqual(chats[0].messages[1].images,['/9j/test']);
  assert.ok(!JSON.stringify(chats[1]).includes('/9j/'));
  enabled=true;
  await assert.rejects(runStep(input,local),LocalError);assert.equal(chats.length,2);
  stub.mock.restore();
});
