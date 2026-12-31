import { z } from 'zod';
import {groupIssue} from './work-groups.ts';
import {themeSchema} from './site-theme.ts';

export const safeId = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(90);
const adminGroupSchema=z.object({id:safeId,name:z.string().trim().min(1).max(40),parentId:safeId.nullable()});
export type AdminGroup=z.infer<typeof adminGroupSchema>;
const text = (max: number) => z.string().max(max);
const localImage = z.string().max(300).refine(v => v === '' || /^(?:\/?assets\/images\/[a-zA-Z0-9_.-]+\.(?:webp|png|jpe?g)|\/media\/[a-z0-9-]+\.(?:webp|png|jpg))$/.test(v), '업로드한 이미지 또는 기존 이미지 경로를 선택해 주세요.');
export const categorySchema = z.object({id:safeId,label:z.string().trim().min(1).max(40),parentId:safeId.nullable().default(null),order:z.number().int().min(0).max(10000).default(0)});
export const videoAddressLimit=8192;
export function cleanVideoAddress(value:string){
  return value.trim().replace(/\r?\n[ \t]*/g,'').replace(/\\&/g,'&').replace(/&amp;/gi,'&');
}
export const projectSchema = z.object({
  adminGroupId:safeId.optional(),
  id:safeId,title:z.string().trim().max(120).default(''),subtitle:text(150).default(''),
  categories:z.array(safeId).max(30).default([]),year:text(20).default(''),order:z.number().int().min(0).max(10000).default(0),
  featured:z.boolean().default(false),sample:z.boolean().default(false),published:z.boolean().default(false),
  cover:localImage.default(''),thumbnail:localImage.optional(),coverAlt:text(500).default(''),
  autoImport:z.object({
    source:z.string().regex(/^[A-Za-z0-9_+=\/-]{1,512}$/),filename:text(1024),folder:text(1024),
    // Removed by publicPortfolio along with the original filename and folder.
    analysis:z.object({
      genre:text(40),references:z.array(text(120)).max(2),
      shots:z.array(z.object({time:z.number().finite().nonnegative(),detail:text(180)})).max(5),
      note:text(180),
    }).optional(),
  }).optional(),
  myboxResource:z.string().regex(/^[A-Za-z0-9_+=\/-]{1,512}$/).optional(),
  youtubeUrl:z.string().max(videoAddressLimit,'영상 주소는 8,192자까지 저장할 수 있습니다.').refine(v => !v || !!youtubeId(v) || myboxVideo(v),'유튜브 링크 또는 MYBOX에서 영상을 연 뒤 복사한 주소를 입력해 주세요.').default(''),
  summary:text(2000).default(''),overview:text(22002).default(''),
  roles:z.array(text(200)).max(40).default([]),tools:z.array(text(100)).max(40).default([]),
  process:z.array(z.object({title:text(200),text:text(10000)})).max(30).default([]),
  images:z.array(z.object({src:localImage,alt:text(500),caption:text(1000)})).max(40).default([]),
});
export const profileSchema = z.object({
  theme:themeSchema.optional(),
  phone:z.string().trim().max(40).refine(v=>!v||(/^\+?[0-9() .-]+$/.test(v)&&v.replace(/\D/g,'').length>=7),'전화번호를 숫자와 하이픈으로 입력해 주세요.').default(''),
  careerDetails:text(30000).default(''),
  heroEyebrow:text(120).default('MOTION DESIGN & 3D VISUALS'),
  heroButtonLabel:text(40).default('대표 영상 보기'),
  heroDisciplines:z.array(text(40)).max(12,'분야 목록은 최대 12개까지 입력할 수 있습니다.').default(['홍보영상','3D','교육영상']),
  heroYoutubeUrl:text(1000).refine(v=>!v||!!youtubeId(v) || myboxVideo(v),'유튜브 링크 또는 MYBOX에서 영상을 연 뒤 복사한 주소를 입력해 주세요.').default('https://www.youtube.com/watch?v=cuBBdURkeQU'),
  name:z.string().trim().min(1).max(100),role:text(200),bio:text(10000),tools:z.array(text(100)).max(40),
  email:z.union([z.literal(''),z.string().email()]),resumeUrl:text(1000).refine(v=>!v||/^https:\/\//.test(v),'이력서는 https 주소로 입력해 주세요.'),draft:z.boolean(),
  heroTitle1:text(40).default('Ideas.'),heroTitle2:text(40).default('In motion.'),
  heroDescription:text(500).default('브랜드의 이야기를 영상으로,\n상상 속 장면을 3D로 만듭니다.'),
});
export const portfolioSchema = z.object({
  profile:profileSchema,categories:z.array(categorySchema).max(100),projects:z.array(projectSchema).max(500),
  adminGroups:z.array(adminGroupSchema).max(500).optional(),
}).superRefine((data,ctx)=>{
  const groups=data.adminGroups??[];
  const issue=groupIssue(groups);
  if(issue)ctx.addIssue({code:'custom',path:['adminGroups'],message:issue});
  const ids=new Set(groups.map(g=>g.id));
  if(data.projects.some(p=>p.adminGroupId&&!ids.has(p.adminGroupId)))
    ctx.addIssue({code:'custom',message:'작품이 속한 그룹을 찾을 수 없습니다.'});
  const cats=new Map(data.categories.map(c=>[c.id,c]));
  if(cats.size!==data.categories.length || cats.has('all'))ctx.addIssue({code:'custom',message:'카테고리 ID가 중복되거나 예약된 값입니다.'});
  if(new Set(data.projects.map(p=>p.id)).size!==data.projects.length)ctx.addIssue({code:'custom',message:'작품 주소가 중복됩니다.'});
  for(const c of data.categories)if(c.parentId && (c.parentId===c.id || !cats.has(c.parentId) || cats.get(c.parentId)?.parentId))ctx.addIssue({code:'custom',message:'하위 카테고리는 최상위 카테고리 아래에만 만들 수 있습니다.'});
  for(const p of data.projects)if(p.categories.some(id=>!cats.has(id)))ctx.addIssue({code:'custom',message:`${p.title}: 사용 중인 카테고리를 먼저 변경해 주세요.`});
});
export type Portfolio=z.infer<typeof portfolioSchema>;
export type Project=z.infer<typeof projectSchema>;
export type Category=z.infer<typeof categorySchema>;
export type Profile=z.infer<typeof profileSchema>;
export function youtubeId(value:string):string|null {
  const valid=(v:string|null|undefined)=>/^[\w-]{11}$/.test(v||'')?v!:null;
  if(valid(value))return value;
  try{const u=new URL(value);if(!['https:','http:'].includes(u.protocol))return null;const h=u.hostname.replace(/^www\./,'');
    if(h==='youtu.be')return valid(u.pathname.split('/')[1]);
    if(!['youtube.com','m.youtube.com','youtube-nocookie.com'].includes(h))return null;
    const parts=u.pathname.split('/').filter(Boolean);return ['embed','shorts','live'].includes(parts[0])?valid(parts[1]):valid(u.searchParams.get('v'));
  }catch{return null;}
}
export function publicPortfolio(data:Portfolio){const sorted=[...data.categories].sort((a,b)=>a.order-b.order);const categories=sorted.filter(c=>!c.parentId).flatMap(c=>[c,...sorted.filter(child=>child.parentId===c.id)]);return {profile:data.profile,categories:[{id:'all',label:'전체',parentId:null,order:-1},...categories],projects:data.projects.filter(p=>p.published).sort((a,b)=>a.order-b.order).map(({myboxResource,autoImport,adminGroupId,...p})=>({
    ...p,myboxPlayback:!!(myboxVideo(p.youtubeUrl)||(!p.youtubeUrl&&myboxResource)),
    youtubeUrl:myboxVideo(p.youtubeUrl)?'':p.youtubeUrl,title:p.title||'제목 없는 작품',
    cover:p.cover||p.images.find(i=>i.src)?.src||p.thumbnail||'/assets/work-cover.svg'
  }))};}
export function imageRefs(data:Portfolio,onlyPublic=false){return new Set(data.projects.filter(p=>!onlyPublic||p.published).flatMap(p=>[p.cover,...(p.thumbnail?[p.thumbnail]:[]),...p.images.map(i=>i.src)]));}
export function sniffImage(bytes:Uint8Array){
  if(bytes.length<12)return null;
  if([137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b))return {mime:'image/png',ext:'png'};
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return {mime:'image/jpeg',ext:'jpg'};
  if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return {mime:'image/webp',ext:'webp'};
  return null;
}

export function myboxVideo(value:string):boolean {
  try {
    const u=new URL(value);
    return value.length<=videoAddressLimit && u.origin==='https://mybox.naver.com' && !u.username && !u.password &&
      /^\/share\/list\/viewer\/[\w=-]+\/?$/.test(u.pathname) &&
      !!u.searchParams.get('shareKey')?.trim();
  } catch { return false; }
}

export const newWorkVisibility={published:true,featured:false,sample:false};
export function workDescription({summary='',overview=''}:{summary?:string;overview?:string}){
  const intro=summary.trim();
  if(!intro)return overview;
  if(!overview.trim())return summary;
  const normalize=(s:string)=>s.trim().replace(/\s+/g,' ');
  if(normalize(overview).startsWith(normalize(intro)))return overview;
  return intro+'\n\n'+overview;
}
