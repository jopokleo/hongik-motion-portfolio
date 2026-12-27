import {myboxVideo,projectSchema,type Project} from './domain.ts';

export type Candidate={id:string;name:string;folderName:string};
export type BatchProps={projects:Project[];blocked:boolean;submit:(items:Candidate[])=>Promise<void>};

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

export function makeDrafts(projects:Project[],items:Candidate[]){
  const fresh=newVideos(projects,items);
  if(projects.length+fresh.length>500)throw Error('작품은 총 500개까지 등록할 수 있습니다. 선택 수를 줄여 주세요.');
  let order=Math.max(0,...projects.map(p=>p.order));
  return fresh.map(({id,name,folderName})=>{
    const base=name.replace(/\.[^.]+$/,'').trim()||name;
    const title=base.slice(0,120).replace(/[\uD800-\uDBFF]$/,'');
    return projectSchema.parse({id:'work-'+crypto.randomUUID(),title,order:Math.min(10000,++order),
      published:false,featured:false,sample:false,myboxResource:id,
      autoImport:{source:id,filename:name,folder:folderName}});
  });
}
