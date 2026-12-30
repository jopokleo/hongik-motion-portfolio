import type {AdminGroup,Portfolio,Project} from './domain.ts';

export const ungrouped='_none';
export const allWorks:WorkFilter={origin:'all',group:'',query:''};
export type WorkFilter={origin:'all'|'auto'|'manual';group:string;query:string};

export function groupIssue(groups:AdminGroup[]){
  if(groups.length>500)return '그룹은 최대 500개까지 만들 수 있습니다.';
  const byId=new Map(groups.map(g=>[g.id,g]));
  if(byId.size!==groups.length)return '그룹 ID가 중복됩니다.';
  const names=new Set<string>(),done=new Set<string>();
  for(const group of groups){
    const key=(group.parentId??'')+':'+group.name.trim().normalize().toLowerCase();
    if(names.has(key))return '같은 위치에 같은 이름의 그룹이 있습니다. 이름을 바꿔 주세요.';
    names.add(key);
    const seen=new Set<string>();
    let id:string|null=group.id;
    while(id!==null&&!done.has(id)){
      if(seen.has(id))return '자기 자신이나 하위 그룹 안으로 옮길 수 없습니다.';
      const entry=byId.get(id);
      if(!entry)return '상위 그룹을 찾을 수 없습니다.';
      seen.add(id);id=entry.parentId;
    }
    seen.forEach(id=>done.add(id));
  }
  return '';
}

export function matchesQuery(p:Project,query:string){
  const q=query.trim().normalize().toLowerCase();
  return !q||[p.title,p.autoImport?.filename,p.autoImport?.folder].some(s=>s?.normalize().toLowerCase().includes(q));
}

// Counts include child folders. The choice of group never changes gallery order.
export function workView(data:Portfolio,filter:WorkFilter){
  const groups=data.adminGroups??[];
  const children=new Map<string|null,AdminGroup[]>();
  for(const g of groups){
    const list=children.get(g.parentId)??[];
    list.push(g);children.set(g.parentId,list);
  }
  const paths=new Map<string,string>(),inside=new Set<string>();
  const counts=new Map<string,number>();
  const searched=data.projects.filter(p=>matchesQuery(p,filter.query));
  const matchesOrigin=(p:Project)=>filter.origin==='all'||!!p.autoImport===(filter.origin==='auto');
  for(const p of searched.filter(matchesOrigin)){
    const key=p.adminGroupId||ungrouped;
    counts.set(key,(counts.get(key)??0)+1);
  }
  function walk(parentId:string|null,path:string,include:boolean){
    let total=0;
    for(const g of children.get(parentId)??[]){
      const full=path?path+' / '+g.name:g.name;
      const match=include||filter.group===g.id;
      paths.set(g.id,full);
      if(match)inside.add(g.id);
      const count=(counts.get(g.id)??0)+walk(g.id,full,match);
      counts.set(g.id,count);total+=count;
    }
    return total;
  }
  counts.set('',walk(null,'',false)+(counts.get(ungrouped)??0));
  if(filter.group===ungrouped)inside.add(ungrouped);
  const scope=searched.filter(p=>!filter.group||inside.has(p.adminGroupId||ungrouped));
  const auto=scope.filter(p=>p.autoImport).length;
  return {paths,counts,totals:{all:scope.length,auto,manual:scope.length-auto},
    visible:scope.filter(matchesOrigin).sort((a,b)=>a.order-b.order)};
}

export function moveWorks(data:Portfolio,ids:Set<string>,to:string|null):Portfolio{
  if(to&&!data.adminGroups?.some(g=>g.id===to))throw Error('그룹을 찾을 수 없습니다.');
  return {...data,projects:data.projects.map(p=>{
    if(!ids.has(p.id))return p;
    const {adminGroupId,...work}=p;
    return to?{...work,adminGroupId:to}:work;
  })};
}

export function dissolveGroup(data:Portfolio,group:AdminGroup):Portfolio{
  const adminGroups=(data.adminGroups??[]).filter(g=>g.id!==group.id)
    .map(g=>g.parentId===group.id?{...g,parentId:group.parentId}:g);
  const direct=data.projects.filter(p=>p.adminGroupId===group.id).map(p=>p.id);
  return moveWorks({...data,adminGroups},new Set(direct),group.parentId);
}

// Recompute from the state before the drag so reversing direction shrinks the range.
export function selectRange(rows:Project[],base:Set<string>,start:number,end:number,checked:boolean){
  const next=new Set(base);
  for(let i=Math.min(start,end);i<=Math.max(start,end);i++){
    if(checked)next.add(rows[i].id);
    else next.delete(rows[i].id);
  }
  return next;
}

export type RemovedWorks={index:number;work:Project}[];
export function removeWorks(data:Portfolio,ids:Set<string>){
  const removed:RemovedWorks=[];
  const projects=data.projects.filter((work,index)=>{
    if(!ids.has(work.id))return true;
    removed.push({index,work});return false;
  });
  return {next:{...data,projects},removed};
}

export function restoreWorks(data:Portfolio,removed:RemovedWorks):Portfolio{
  const projects=[...data.projects];
  const groups=new Set(data.adminGroups?.map(g=>g.id)),cats=new Set(data.categories.map(c=>c.id));
  for(const {index,work} of removed){
    if(projects.some(p=>p.id===work.id))continue;
    const restored={...work,categories:work.categories.filter(id=>cats.has(id))};
    if(restored.adminGroupId&&!groups.has(restored.adminGroupId))delete restored.adminGroupId;
    projects.splice(index,0,restored);
  }
  return {...data,projects};
}
