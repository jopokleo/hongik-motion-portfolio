import {myboxVideo,projectSchema,workDescription,type Project,type Category} from './domain.ts';
import type {DraftText} from './draft-content.ts';

export type Candidate={id:string;name:string;folderName:string;existing?:string};
export type BatchUpdate={item:Candidate;stage:string;error?:string;saved?:{id:string;title:string;photos?:number;warning?:string};sheet?:string};
export type BatchProps={
  projects:Project[];blocked:boolean;
  submit:(items:Candidate[])=>Promise<void>;
  writeDrafts:(items:Candidate[],signal:AbortSignal,report:(update:BatchUpdate)=>void,photos:boolean)=>Promise<void>;
  review:(id:string)=>void;
};

function identity(id:string){
  try{
    const [owner,file,kind]=atob(id).split('|');
    if(owner&&/^\d+$/.test(file)&&kind==='F')return 'file:'+owner+'|'+file;
  }catch{}
  return 'resource:'+id;
}

export function newVideos(projects:Project[],items:Candidate[]){
  const known=new Set<string>();
  for(const p of projects){
    if(p.autoImport)known.add(identity(p.autoImport.source));
    if(p.myboxResource)known.add(identity(p.myboxResource));
    if(myboxVideo(p.youtubeUrl))known.add(identity(new URL(p.youtubeUrl).pathname.split('/').filter(Boolean).pop()!));
  }
  return items.filter(item=>{
    const key=identity(item.id);
    if(known.has(key))return false;
    known.add(key);return true;
  });
}

function fileTitle(name:string){
  const base=name.replace(/\.[^.]+$/,'').trim()||name;
  return base.slice(0,120).replace(/[\uD800-\uDBFF]$/,'');
}

export function makeDrafts(projects:Project[],items:Candidate[]){
  const fresh=newVideos(projects,items);
  if(projects.length+fresh.length>500)throw Error('작품은 총 500개까지 등록할 수 있습니다. 선택 수를 줄여 주세요.');
  let order=Math.max(0,...projects.map(p=>p.order));
  return fresh.map(({id,name,folderName})=>{
    const title=fileTitle(name);
    return projectSchema.parse({id:'work-'+crypto.randomUUID(),title,order:Math.min(10000,++order),
      published:false,featured:false,sample:false,myboxResource:id,
      autoImport:{source:id,filename:name,folder:folderName}});
  });
}

function canFill(project:Project,id:string){
  return !project.published&&!project.sample&&!project.featured&&!project.youtubeUrl&&
    !!project.myboxResource&&!!project.autoImport&&!project.autoImport.analysis&&
    identity(project.myboxResource)===identity(id)&&identity(project.autoImport.source)===identity(id)&&
    !workDescription(project).trim();
}

export function emptyDrafts(projects:Project[],items:Candidate[]){
  const available=projects.filter(p=>p.myboxResource&&canFill(p,p.myboxResource));
  return newVideos([],items).flatMap(item=>{
    const project=available.find(p=>identity(p.myboxResource!)===identity(item.id));
    return project?[{...item,existing:project.id}]:[];
  });
}

// Only allow text fields to come from the writer. Source, visibility and
// project identity always come from the editor's current snapshot.
export function withDraftText(projects:Project[],categories:Category[],item:Candidate,text:DraftText){
  const work=item.existing?projects.find(p=>p.id===item.existing&&canFill(p,item.id)):makeDrafts(projects,[item])[0];
  if(!work?.autoImport)throw Error('이미 등록되었거나 수정된 영상입니다.');
  const copy=text.writing;
  const keepTitle=work.title&&work.title!==fileTitle(work.autoImport.filename);
  const ids=categories.filter(c=>copy.labels.includes(c.label)).map(c=>c.id);
  const project=projectSchema.parse({...work,
    title:keepTitle?work.title:copy.title,subtitle:work.subtitle.trim()?work.subtitle:copy.subtitle,
    summary:copy.summary,overview:copy.overview,
    categories:work.categories.length?work.categories:ids.slice(0,3),
    autoImport:{...work.autoImport,analysis:text.analysis},
    published:false,sample:false,featured:false,
  });
  return {project,projects:item.existing?projects.map(p=>p.id===project.id?project:p):[...projects,project]};
}
