import {highlightCount} from './highlight-selection.ts';
import {z} from 'zod';
import {workDescription,type Category,type Project} from './domain.ts';

export const genres=['제품 홍보','산업·기술','3D 시각화','기업·브랜드','홈쇼핑','SNS·숏폼','교육·사용법','모션그래픽','행사·인터뷰','기타'] as const;
const plain=(max:number)=>z.string().trim().max(max).refine(t=>!/(?:https?:|www\.|shareKey=|resourceKey=|<[^>]+>|[\u0000-\u0008\u000b-\u001f])/i.test(t));
const required=(max:number)=>plain(max).refine(s=>s.length>0);

export const observationSchema=z.object({
  genre:z.enum(genres),subject:required(160),
  shots:z.array(z.object({frame:z.number().int().min(1).max(highlightCount),detail:required(180)})).min(2).max(5),
  note:plain(180).default(''),
}).refine(o=>new Set(o.shots.map(s=>s.frame)).size===o.shots.length);
export type Observation=z.infer<typeof observationSchema>;

export const writingSchema=z.object({
  title:required(120),subtitle:plain(150).default(''),summary:required(300),
  overview:required(1200),labels:z.array(plain(40)).max(3).default([]),
}).refine(w=>/[가-힣]/.test(w.summary)&&/[가-힣]/.test(w.overview)&&w.summary!==w.overview);
export type Writing=z.infer<typeof writingSchema>;

const patterns:Record<Observation['genre'],RegExp>={
  '제품 홍보':/제품|상품|신제품|제품광고|제품영상|product|커머스|상세페이지/i,
  '산업·기술':/산업|기계|제조|설비|장비|공정|공작|기술|반도체|솔루션|기구|산업재|시스템|공장|자동화/i,
  '홈쇼핑':/홈쇼핑|라이브커머스|방송판매|쇼호스트/i,
  'SNS·숏폼':/SNS|숏폼|쇼츠|릴스|shorts|reels|인스타/i,
  '3D 시각화':/3d|렌더|시각화|모델링|cgi|분해도|단면도|투시도/i,
  '기업·브랜드':/기업|브랜드|회사|기관|비전|캠페인|brand/i,
  '교육·사용법':/교육|강의|매뉴얼|가이드|학습|사용법|튜토리얼|이러닝|강좌|안내/i,
  '모션그래픽':/모션|그래픽|키네틱|타이포|인포그래픽|motion/i,
  '행사·인터뷰':/행사|인터뷰|스케치|세미나|컨퍼런스|포럼|발표회|전시회|행사장/i,
  '기타':/$^/,
};

// Rank a small set of public, reviewed descriptions in the browser. Never
// include another work's URL, filenames, attribution, credits or private notes.
export function similarExamples(projects:Project[],categories:Category[],observation:Observation){
  const pattern=patterns[observation.genre];
  const terms=[...new Set((observation.subject+' '+observation.shots.map(s=>s.detail).join(' '))
    .toLowerCase().match(/[가-힣a-z0-9]{2,}/g))].filter(s=>!/^(보이는|있는|화면|장면|영상|모습|보인다|통해|위해)$/.test(s));
  const labels=new Map(categories.map(c=>[c.id,c.label]));
  const ranked=projects.filter(p=>p.published&&!p.sample).map(p=>{
    const intro=workDescription(p).replace(/https?:\/\/\S+|\S+@\S+|\d{2,3}[- ]\d{3,4}[- ]\d{4}/gi,'')
      .replace(/\s+/g,' ').trim().slice(0,360);
    const heading=[p.title,...p.categories.map(id=>labels.get(id))].join(' ');
    const content=(heading+' '+intro).toLowerCase();
    const matches=terms.filter(t=>content.includes(t)).length;
    let score=pattern.test(heading)?5:pattern.test(intro)?3:0;
    if(matches>=2||score)score+=Math.min(matches,5)+Math.min(2,Math.floor(intro.length/80));
    return {title:p.title,intro,score};
  }).filter(e=>e.intro.length>=20&&e.score>0).sort((a,b)=>b.score-a.score);
  return ranked.filter((r,i)=>ranked.findIndex(s=>s.intro===r.intro)===i).slice(0,2);
}

export function repeatsExample(copy:Writing,examples:string[]){
  const normalize=(s:string)=>s.toLowerCase().replace(/[\s.,!?·]/g,'');
  const text=normalize(copy.summary+' '+copy.overview);
  return examples.some(example=>{
    const source=normalize(example);
    for(let i=0;i+22<=source.length;i++)if(text.includes(source.slice(i,i+22)))return true;
    return source.length>=14&&text.includes(source);
  });
}

export type DraftText={
  writing:Writing;
  analysis:NonNullable<NonNullable<Project['autoImport']>['analysis']>;
};
