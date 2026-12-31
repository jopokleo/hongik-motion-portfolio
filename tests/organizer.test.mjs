import test from 'node:test';
import assert from 'node:assert/strict';
import {portfolioSchema,publicPortfolio} from '../lib/domain.ts';
import {workView,allWorks,moveWorks,dissolveGroup,removeWorks,restoreWorks,selectRange,ungrouped} from '../lib/work-groups.ts';
import {chooseHighlights,frameQuality} from '../lib/highlight-selection.ts';

const legacy=portfolioSchema.parse({
  profile:{name:'Editor',role:'',bio:'',email:'',resumeUrl:'',tools:[],draft:false},
  categories:[{id:'promo',label:'홍보'}],
  projects:[
    {id:'a',title:'첫 번째',order:4,published:true,categories:['promo']},
    {id:'b',title:'기계',order:1,autoImport:{filename:'AX15.mp4',folder:'폴더',source:'test'}},
    {id:'c',title:'축제',order:3,published:true},
    {id:'d',title:'교육',order:2},
  ]
});
const parent={id:'p',name:'장비',parentId:null};
const child={id:'q',name:'2026년',parentId:'p'};
const leaf={id:'r',name:'3D',parentId:'q'};
const data=moveWorks(moveWorks({...legacy,adminGroups:[parent,child,leaf]},new Set(['a','b']),'r'),new Set(['c']),'p');

test('private groups round trip without changing public data or work order',()=>{
  assert.deepEqual(publicPortfolio(portfolioSchema.parse(data)),publicPortfolio(legacy));
  assert.deepEqual(data.projects.map(p=>p.id),legacy.projects.map(p=>p.id));
  assert.equal(workView(legacy,allWorks).counts.get(ungrouped),4);
  const nested=workView(data,{...allWorks,group:'p'});
  assert.deepEqual(nested.visible.map(p=>p.id),['b','c','a']);
  assert.equal(nested.paths.get('r'),'장비 / 2026년 / 3D');
  assert.equal(nested.counts.get('q'),2);
  assert.deepEqual(nested.totals,{auto:1,manual:2,all:3});
  for(const query of ['ax15','폴더','기계']){
    const auto=workView(data,{origin:'auto',group:'q',query});
    assert.deepEqual(auto.visible.map(p=>p.id),['b']);
  }
  assert.equal(workView(data,{origin:'manual',group:ungrouped,query:''}).visible[0].id,'d');
});

test('group references and sibling names are validated, cycles fail closed',()=>{
  for(const adminGroups of [
    [parent,child],[parent,child,leaf,leaf],
    [parent,child,leaf,{...leaf,id:'s',name:'  3d '}],
    [{...parent,parentId:'r'},child,leaf],
    [{...parent,parentId:'p'},child,leaf],
    [parent,{...child,parentId:'x'},leaf],
  ])assert.equal(portfolioSchema.safeParse({...data,adminGroups}).success,false);
  assert.equal(portfolioSchema.safeParse({...data,adminGroups:[parent,child,leaf,{...leaf,id:'s',parentId:null}]}).success,true);
});

test('dissolving a folder promotes children and keeps all works',()=>{
  const moved=moveWorks(data,new Set(['d']),'q');
  const next=portfolioSchema.parse(dissolveGroup(moved,child));
  assert.equal(next.adminGroups.find(g=>g.id==='r').parentId,'p');
  assert.equal(next.projects[3].adminGroupId,'p');
  assert.equal(dissolveGroup(next,parent).projects[3].adminGroupId,undefined);
  assert.deepEqual(publicPortfolio(next),publicPortfolio(legacy));
});

test('drag, reverse, and undo only affect visible IDs and preserve later edits',()=>{
  const rows=workView(data,{...allWorks,group:'p'}).visible;
  const start=new Set(['a']);
  assert.deepEqual(selectRange(rows,start,1,0,true),new Set(['b','c','a']));
  const ids=selectRange(rows,start,1,1,true);
  assert.deepEqual(ids,new Set(['c','a']));
  assert.deepEqual(selectRange(rows,ids,2,1,false),new Set());
  const {next,removed}=removeWorks(data,ids);
  assert.deepEqual(next.projects.map(p=>p.id),['b','d']);
  assert.deepEqual(restoreWorks(next,removed),data);
  const changed=moveWorks(next,new Set(['d']),'p');
  const restored=restoreWorks({...dissolveGroup(changed,leaf),categories:[]},removed);
  assert.equal(restored.projects[3].adminGroupId,'p');
  assert.equal(restored.projects[0].adminGroupId,undefined);
  assert.equal(portfolioSchema.safeParse(restored).success,true);
});

function frame(time,color,quality=23){
  return {time,quality,pixels:Uint8ClampedArray.of(color,color,color,255)};
}
test('highlights use local observations, filter blank/duplicate shots and keep chronological order',()=>{
  assert.equal(frameQuality(new Uint8ClampedArray(64),4),0);
  assert.equal(frameQuality(new Uint8ClampedArray(64).fill(255),4),0);
  assert.ok(frameQuality(Uint8ClampedArray.of(0,0,0,255,255,255,255,255),2)>0);
  const samples=Array.from({length:9},(_,i)=>frame(i,20*i));
  const result=chooseHighlights([frame(10,200,0),...samples,frame(14,120)],[6,2]);
  assert.equal(result.frames.length,6);
  assert.equal(chooseHighlights(samples,[],9).frames.length,6);
  assert.equal(result.cover.time,2);
  assert.ok(result.frames.includes(samples[6]));
  assert.ok(!result.frames.some(s=>s.time===10));
  assert.equal(new Set(result.frames.map(s=>s.pixels[0])).size,6);
  assert.deepEqual(result.frames,[...result.frames].sort((a,b)=>a.time-b.time));
  assert.equal(chooseHighlights([samples[0],samples[0]],[]).frames.length,1);
  assert.equal(chooseHighlights(samples,[],4).frames.length,4);
});
