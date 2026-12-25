import type {Project} from './domain.ts';
type Photo=Project['images'][number];
export function chooseCover(photo:Photo){
  return {cover:photo.src,coverAlt:photo.alt,thumbnail:undefined};
}
export function filterPhotos(work:Project,selected:number[],keep=false){
  const images=work.images.filter((_,i)=>selected.includes(i)===keep);
  const lostCover=work.images.some(row=>row.src===work.cover)&&!images.some(row=>row.src===work.cover);
  return {...work,images,...(lostCover?chooseCover(images[0]||{src:'',alt:'',caption:''}):{})};
}
export function movePhoto(images:Photo[],from:number,to:number){
  if(from===to||!images[from]||!images[to])return images;
  const next=images.slice();
  next.splice(to,0,...next.splice(from,1));
  return next;
}
export function replacePhoto(work:Project,index:number,src:string){
  const prior=work.images[index];
  if(!prior)return work;
  const replacement={...prior,src};
  return {...work,images:work.images.map((photo,i)=>i===index?replacement:photo),
    ...(work.cover===prior.src?{cover:src,thumbnail:undefined}:{})};
}
