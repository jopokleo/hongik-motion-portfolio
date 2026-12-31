'use client';
import {useEffect,useRef,useState} from 'react';
import {Check,Film,LockKeyhole,MonitorPlay,Play,X} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {emptyDrafts,newVideos,type BatchProps,type BatchUpdate,type Candidate} from '@/lib/mybox-batch';
import {previewUrl} from './mybox-sample';
import {responseData} from './upload-client';
import LocalSetup from './local-setup';

type Folder={id:string;name:string};
type Row=Folder & {folder:boolean};
type List={fresh:Candidate[];empty:Candidate[];skipped:number};

export default function BatchImport({folder,projects,blocked,submit,writeDrafts,review}:BatchProps & {folder:Folder}){
 const modal=useRef<HTMLDialogElement>(null);
 const task=useRef<AbortController|null>(null);
 const [deep,setDeep]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
 const [list,setList]=useState<List|null>(null),[ai,setAi]=useState(true);
 const [preview,setPreview]=useState<Candidate|null>(null),[previewError,setPreviewError]=useState(false);
 const [selected,setSelected]=useState(new Set<string>()),[saving,setSaving]=useState(false);
 const [active,setActive]=useState<BatchUpdate|null>(null),[results,setResults]=useState<BatchUpdate[]>([]);
 const [photos,setPhotos]=useState(true);
 const [started,setStarted]=useState(false),[stopping,setStopping]=useState(false);
 const capacity=Math.max(0,500-projects.length);
 const items=list?(ai?[...list.fresh,...list.empty]:list.fresh):[];
 const chosen=items.filter(i=>selected.has(i.id));
 const countNew=chosen.filter(i=>!i.existing).length;
 const saved=results.filter(r=>r.saved),failed=results.filter(r=>r.error);
 const selectable=items.filter((item,i)=>item.existing||i<capacity);
 const running=saving||!!status;
 useEffect(()=>()=>task.current?.abort(),[]);
 function reset(){
   setStatus('');setList(null);setPreview(null);setError('');setActive(null);setResults([]);
   setStarted(false);setStopping(false);setSelected(new Set());
 }
 function close(){
   if(saving)return;
   task.current?.abort();reset();modal.current?.close();
 }
 function openDraft(id:string){close();review(id);}
 async function scan(){
   task.current?.abort();
   const c=new AbortController();task.current=c;
   setError('');setList(null);setPreview(null);
   const queue=[folder],seen=new Set([folder.id]),all:Candidate[]=[];
   try{
     for(const current of queue){
       const cursors=new Set<string>();let cursor='';
       do{
         setStatus(current.name+' · 영상 '+all.length+'개 확인 중');
         if(cursors.has(cursor))throw Error('목록이 반복되어 중단했습니다. 다시 시도해 주세요.');
         cursors.add(cursor);
         const res=await fetch('/api/admin/mybox/browse',{method:'POST',headers:{'Content-Type':'application/json','X-Portfolio-Editor':'1'},signal:c.signal,body:JSON.stringify({folder:current.id,cursor})});
         const data=await responseData<{items:Row[];next:string}>(res);
         for(const row of data.items){
           if(row.folder){
             if(deep&&!seen.has(row.id)){seen.add(row.id);queue.push(row);}
           }else all.push({id:row.id,name:row.name,folderName:current.name});
         }
         cursor=data.next;
       }while(cursor);
     }
     c.signal.throwIfAborted();
     const fresh=newVideos(projects,all),empty=emptyDrafts(projects,all);
     setList({fresh,empty,skipped:all.length-fresh.length-empty.length});
     setSelected(new Set(ai?[]:fresh.slice(0,capacity).map(i=>i.id)));
   }catch(e){if(!c.signal.aborted)setError((e as Error).message);}
   finally{if(task.current===c)setStatus('');}
 }
 function mode(value:boolean){
   setAi(value);setPreview(null);setError('');
   setSelected(new Set(value?[]:list?.fresh.slice(0,capacity).map(i=>i.id)));
 }
 async function apply(){
   if(!list||saving||!chosen.length||blocked)return;
   setSaving(true);setError('');setPreview(null);setStopping(false);
   const c=new AbortController();task.current=c;
   try{
     if(!ai){await submit(chosen);modal.current?.close();return;}
     setStarted(true);setResults([]);
     await writeDrafts(chosen,c.signal,update=>{
       if(update.saved||update.error){
         setResults(old=>[...old,update]);setActive(null);
       }else setActive(update);
     },photos);
   }catch(e){if(!c.signal.aborted)setError((e as Error).message);}
   finally{setActive(null);setSaving(false);}
 }
 const first=saved[0]?.saved;
 return <>
  <Button type="button" className="mb-3 w-full" disabled={blocked} onClick={()=>{
    reset();setDeep(false);setAi(true);modal.current?.showModal();
  }}><MonitorPlay size={17}/>이 폴더 일괄 등록 · AI 초안</Button>
  {blocked&&<p className="text-xs mb-3">변경 사항을 먼저 저장하면 일괄 등록할 수 있습니다.</p>}
  <dialog className="batch-dialog" aria-labelledby="batch-title" ref={modal} onCancel={e=>{e.preventDefault();close();}}>
    <header className="batch-title">
      <div><span><LockKeyhole size={13}/> 비공개 초안</span><h3 id="batch-title">MYBOX 영상 일괄 등록</h3></div>
      <Button type="button" size="icon" variant="ghost" aria-label="닫기" disabled={saving} onClick={close}><X/></Button>
    </header>
    <p className="batch-folder"><Film size={16}/>{folder.name}</p>
    {!started?<>

      <div className="draft-mode" role="group" aria-label="등록 방식">
        <button type="button" aria-pressed={ai} disabled={running} onClick={()=>mode(true)}>내 PC에서 AI 초안 작성</button>
        <button type="button" aria-pressed={!ai} disabled={running} onClick={()=>mode(false)}>파일명만 등록</button>
      </div>
      {ai?<><p className="batch-help">제목과 장면 6컷을 분석하고, 비슷한 공개 작품의 글을 참고해 작품명·부제·소개·분류를 작성합니다. 분석은 내 PC에서만 진행합니다.</p>
        <label className="draft-check"><input type="checkbox" disabled={running} checked={photos} onChange={e=>setPhotos(e.target.checked)}/>하이라이트 사진 6장 자동 등록</label>
        {photos&&<p className="batch-help">장면을 골라 비공개 초안에 사진과 대표 이미지를 저장합니다. 기존 사진은 유지합니다. 구분되는 장면이 적으면 6장보다 적게 등록됩니다.</p>}
        <LocalSetup/></>
        :<p className="batch-help">파일명에서 확장자를 빼고 비공개 작품으로 추가합니다. 소개와 사진은 나중에 입력할 수 있습니다.</p>}
      <label className="draft-check"><input type="checkbox" disabled={running} checked={deep} onChange={e=>{setDeep(e.target.checked);setList(null);setPreview(null);setSelected(new Set());}}/>하위 폴더 포함</label>
      {status&&<p role="status" className="batch-help">{status}</p>}
      {list&&<>
        <p className="batch-count">신규 {list.fresh.length}개{ai&&' · 소개가 빈 초안 '+list.empty.length+'개'} · 중복 제외 {list.skipped+(ai?0:list.empty.length)}개</p>
        {list.fresh.length>capacity&&<p>새 작품은 {capacity}개까지 추가할 수 있습니다.</p>}
        {ai&&!!list.empty.length&&<p className="batch-help">기존 비공개 초안을 선택하면 빈 소개를 채웁니다. 직접 수정한 제목과 분류는 유지합니다.</p>}
        {!items.length?<p className="batch-help">등록할 영상이 없습니다.</p>:<>
          <div className="batch-count"><label className="draft-check"><input type="checkbox" disabled={saving||!selectable.length} checked={!!chosen.length&&chosen.length===selectable.length}
            onChange={e=>setSelected(new Set(e.target.checked?selectable.map(i=>i.id):[]))}/>전체 선택</label><strong>{chosen.length}개 선택</strong></div>
          <div className="draft-files">{items.map(item=><div key={item.id} className="draft-row">
            <label><input type="checkbox" disabled={saving||(!selected.has(item.id)&&!item.existing&&countNew>=capacity)}
              checked={selected.has(item.id)} onChange={()=>{const next=new Set(selected);if(next.has(item.id))next.delete(item.id);else next.add(item.id);setSelected(next);}}/>
              <span>{item.name}<small>{item.folderName}{item.existing?' · 기존 빈 초안':''}</small></span></label>
            <Button size="sm" variant="ghost" type="button" disabled={saving} onClick={()=>{setPreviewError(false);setPreview(preview?.id===item.id?null:item);}}>
              {preview?.id===item.id?'닫기':<><Play size={14}/>재생</>}
            </Button>
          </div>)}</div>
        </>}
        {preview&&<div className="draft-preview">
          <p>{preview.name}</p>
          <video key={preview.id} aria-label={preview.name} controls playsInline autoPlay muted src={previewUrl(preview.id)} onError={()=>setPreviewError(true)}/>
          {previewError&&<p role="alert">재생할 수 없습니다. MYBOX 연결과 영상 형식을 확인해 주세요.</p>}
        </div>}
      </>}
    </>:<>
      <div className="batch-count" role="status"><strong>{saving?(stopping?'중단 중…':'내 PC에서 처리 중'):stopping?'작업 중단':error?'작업 확인':'작업 완료'}</strong>
        <span>저장 {saved.length} · 실패 {failed.length} · 남은 영상 {chosen.length-results.length}</span></div>
      <progress className="draft-progress" value={results.length} max={chosen.length||1}/>
      {active&&<div className="draft-preview">
        <p>{active.item.name}</p><strong>{active.stage}</strong>
        {active.sheet&&<figure><img src={active.sheet} alt="내 PC에서 추출한 분석 장면 6컷"/>
          <figcaption>분석용 미리보기 6컷 · {photos?'기존 사진 포함 최대 6장':'글만 작성'}</figcaption></figure>}
      </div>}
      {!!results.length&&<div className="draft-files">{results.map(({item,saved,error})=><div key={item.id} className="draft-row">
        {saved?<><Check size={16} className="text-emerald-300"/><span>{saved.title}<small>{item.name} · 사진 {saved.photos}장</small>
          {saved.warning&&<small className="draft-failure">{saved.warning} 작품 목록에서 사진을 다시 채울 수 있습니다.</small>}</span>
          <Button size="sm" variant="outline" type="button" disabled={saving} onClick={()=>openDraft(saved.id)}>검토</Button></>
          :<span>{item.name}<small className="draft-failure">{error}</small></span>}
      </div>)}</div>}
      <p className="batch-help">{saving?'완료된 작품부터 저장합니다. 작업이 끝날 때까지 이 탭을 유지해 주세요.':'다시 목록을 확인하면 저장된 작품은 건너뜁니다.'}</p>
    </>}
    {error&&<p role="alert" className="draft-failure">{error}</p>}
    <footer className="draft-actions">
      {!started?<><Button type="button" variant="outline" disabled={saving} onClick={close}>{status?'중단':'닫기'}</Button>
        {!status&&(!list?<Button type="button" onClick={scan}>등록할 영상 확인</Button>:<Button type="button" disabled={saving||!chosen.length||blocked} onClick={apply}>{saving?'저장 중…':chosen.length+'개 '+(ai?'AI 초안 작성·저장':'비공개 초안 등록')}</Button>)}</>
        :saving?<Button variant="outline" type="button" disabled={stopping} onClick={()=>{setStopping(true);task.current?.abort();}}>중단</Button>
        :<><Button type="button" variant="outline" onClick={reset}>다시 선택</Button>
          {first?<Button type="button" onClick={()=>openDraft(first.id)}>저장한 초안 검토</Button>:<Button type="button" onClick={close}>닫기</Button>}</>}
    </footer>
  </dialog>
 </>;
}
