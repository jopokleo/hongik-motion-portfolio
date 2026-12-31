import type {Project} from './domain.ts';

// Only complete portfolio uploads have /media/ URLs. Built-in assets and
// MYBOX video identifiers must never enter a storage deletion query.
export const mediaIdPattern=/^[a-z0-9-]+\.(?:webp|png|jpg)$/;
export function uploadIds(projects:Project[]){
  const ids=new Set<string>();
  for(const p of projects){
    for(const src of [p.cover,p.thumbnail,...(p.images??[]).map(i=>i.src)]){
      if(src?.startsWith('/media/')&&mediaIdPattern.test(src.slice(7)))ids.add(src.slice(7));
    }
  }
  return ids;
}

export function planMediaChange(before:Project[],after:Project[]){
  const retained=new Set(after.map(p=>p.id));
  const used=uploadIds(after);
  const previous=uploadIds(before);
  const dropped=uploadIds(before.filter(p=>!retained.has(p.id)));
  return {
    remove:[...dropped].filter(id=>!used.has(id)),
    attach:[...used].filter(id=>!previous.has(id)),
  };
}

export type MediaUsage={count:number;bytes:number};
export type MediaFile={id:string;name:string;size:number;created_at:string};
export type StorageReport={
  revision:number;used:MediaUsage;protected:MediaUsage;unused:MediaUsage;total:MediaUsage;
  files:MediaFile[];next:string;
};

export function fileSize(bytes:number){
  const scale=bytes>=1024**3?3:bytes>=1024**2?2:bytes>=1024?1:0;
  return (bytes/1024**scale).toLocaleString('ko-KR',{maximumFractionDigits:scale?2:0})+' '+['B','KB','MB','GB'][scale];
}
