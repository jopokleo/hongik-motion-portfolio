import type {Portfolio} from '@/lib/domain';
import {similarExamples} from '@/lib/draft-content';
import {runStep} from '@/lib/draft-writer';
import {withDraftText,type BatchUpdate,type Candidate} from '@/lib/mybox-batch';
import {sampleVideo} from './mybox-sample';
import {addHighlights} from './highlights';
import {localWriter,LocalError} from './local-writer';

type Snapshot={data:Portfolio;revision:number;updatedAt:string|null};
type Store=(data:Portfolio,revision:number)=>Promise<Snapshot>;
export class SaveError extends Error {}

// A committed item is the base for the next save, including after a stop.
// Never abort an in-flight save whose outcome would otherwise be unknown.
export async function generateDrafts(initial:Snapshot,items:Candidate[],signal:AbortSignal,
  report:(update:BatchUpdate)=>void,save:Store,photos:boolean){
  if(!items.length)return;
  const run=await localWriter(signal,stage=>report({item:items[0],stage}));
  let current=initial;
  for(const item of items){
    if(signal.aborted)break;
    let sheet='';
    const show=(stage:string)=>report({item,stage,sheet});
    try{
      show('MYBOX 영상 연결 중');
      const needsPhotos=photos&&(!item.existing||(current.data.projects.find(p=>p.id===item.existing)?.images.length??6)<6);
      const sample=await sampleVideo(item.id,signal,n=>show('장면 추출 '+n+' / 9'),needsPhotos);
      sheet=sample.image;
      signal.throwIfAborted();
      show('1차 · 제목과 장면 분석');
      const observations=await runStep({step:'observe',filename:item.name,image:sheet},run);
      if(!observations)throw Error('장면을 충분히 식별하지 못했습니다. 원본을 확인해 주세요.');
      const {projects,categories}=current.data;
      const refs=similarExamples(projects,categories,observations);
      signal.throwIfAborted();
      show('2차 · '+observations.genre+' 소개 작성');
      const labels=categories.map(c=>c.label);
      let writing=await runStep({step:'write',observations,examples:refs.map(r=>r.intro),labels},run);
      if(!writing&&refs.length){
        signal.throwIfAborted();
        show('2차 · 참고 문장과 겹치지 않게 다시 작성');
        writing=await runStep({step:'write',observations,examples:[],labels},run);
        refs.length=0;
      }
      if(!writing)throw Error('소개 문장을 확인할 수 없습니다. 다시 시도해 주세요.');
      const next=withDraftText(projects,categories,item,{
        writing,analysis:{
          genre:observations.genre,note:observations.note,references:refs.map(r=>r.title),
          shots:observations.shots.map(s=>({time:sample.times[s.frame-1],detail:s.detail})),
        },
      });
      signal.throwIfAborted();
      let work=next.project,warning=sample.photoError;
      if(needsPhotos&&!warning){
        try{
          work=await addHighlights(work,sample.stills,signal,show);
          if(work.images.length<6)warning='구분되는 장면이 부족합니다.';
        }catch(e){
          signal.throwIfAborted();
          warning='사진을 저장하지 못했습니다. '+(e as Error).message;
        }
      }
      signal.throwIfAborted();
      show('비공개 저장 중');
      const updated=next.projects.map(p=>p.id===work.id?work:p);
      current=await save({...current.data,projects:updated},current.revision);
      report({item,stage:'저장 완료',saved:{id:work.id,title:work.title,photos:work.images.length,warning}});
    }catch(e){
      if(e instanceof SaveError||e instanceof LocalError)throw e;
      if(signal.aborted)break;
      const error=e instanceof Error?e.message:'영상 처리에 실패했습니다.';
      report({item,stage:'저장 안 됨',error});
    }
  }
}
