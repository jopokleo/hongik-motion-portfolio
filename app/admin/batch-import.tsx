'use client';
import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {newVideos,type BatchProps,type Candidate} from '@/lib/mybox-batch';

type Folder={id:string;name:string};
type Row=Folder & {folder:boolean};
export default function BatchImport({folder,projects,blocked,submit}:BatchProps & {folder:Folder}){
 const modal=useRef<HTMLDialogElement>(null);
 const task=useRef<AbortController|null>(null);
 const [deep,setDeep]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
 const [list,setList]=useState<Candidate[]|null>(null),[skipped,setSkipped]=useState(0);
 const [selected,setSelected]=useState(new Set<string>()),[saving,setSaving]=useState(false);
 const capacity=500-projects.length;
 useEffect(()=>()=>task.current?.abort(),[]);
 async function scan(){
   task.current?.abort();
   const c=new AbortController();task.current=c;
   setError('');setList(null);
   const queue=[folder],seen=new Set([folder.id]),all:Candidate[]=[];
   try{
     for(const current of queue){
       const cursors=new Set<string>();let cursor='';
       do{
         setStatus(current.name+' · 영상 '+all.length+'개 확인 중');
         if(cursors.has(cursor))throw Error('목록이 반복되어 중단했습니다. 다시 시도해 주세요.');
         cursors.add(cursor);
         const res=await fetch('/api/admin/mybox/browse',{method:'POST',headers:{'Content-Type':'application/json','X-Portfolio-Editor':'1'},signal:c.signal,body:JSON.stringify({folder:current.id,cursor})});
         const data=await res.json() as {items:Row[];next:string;error?:string};
         if(!res.ok)throw Error(data.error||'목록을 불러오지 못했습니다.');
         for(const row of data.items){
           if(row.folder){
             if(deep&&!seen.has(row.id)){seen.add(row.id);queue.push(row);}
           }else all.push({id:row.id,name:row.name,folderName:current.name});
         }
         cursor=data.next;
       }while(cursor);
     }
     c.signal.throwIfAborted();
     const fresh=newVideos(projects,all);
     setList(fresh);setSkipped(all.length-fresh.length);setSelected(new Set(fresh.slice(0,capacity).map(x=>x.id)));
   }catch(e){if(!c.signal.aborted)setError((e as Error).message);}
   finally{if(task.current===c)setStatus('');}
 }
 function close(){task.current?.abort();modal.current?.close();}
 async function apply(){
   if(!list||saving)return;
   setSaving(true);setError('');
   try{await submit(list.filter(x=>selected.has(x.id)));close();}
   catch(e){setError((e as Error).message);}
   finally{setSaving(false);}
 }
 return <>
  <Button type="button" className="mb-3 w-full" disabled={blocked} onClick={()=>{setList(null);setError('');setDeep(false);modal.current?.showModal();}}>이 폴더 일괄 등록</Button>
  {blocked&&<p className="text-xs mb-3">변경 사항을 먼저 저장하면 일괄 등록할 수 있습니다.</p>}
  <dialog className="batch-dialog" ref={modal} onCancel={e=>{e.preventDefault();if(!saving)close();}}>
   <h3 className="font-semibold text-lg">MYBOX 일괄 등록</h3>
   <p className="my-2 break-all text-sky-200">{folder.name}</p>
   <p className="text-sm text-slate-300">확장자를 뺀 파일명으로 비공개 초안을 저장합니다. 기존 작품은 건너뛰며 사진은 작품 관리에서 추출할 수 있습니다.</p>
   <label className="flex gap-2 my-4"><input type="checkbox" disabled={!!status||saving} checked={deep} onChange={e=>{setDeep(e.target.checked);setList(null);}}/>하위 폴더 포함</label>
   {status&&<p role="status">{status}</p>}
   {list&&<>
     <p className="mb-3 text-sm">신규 {list.length}개 · 중복 제외 {skipped}개 · 선택 {selected.size}개</p>
     {list.length>capacity&&<p>추가 가능한 작품은 {capacity}개입니다.</p>}
     {!!list.length&&<><label className="flex gap-2 mb-2"><input type="checkbox" disabled={saving||!capacity} checked={selected.size===Math.min(capacity,list.length)&&!!capacity} onChange={e=>setSelected(new Set(e.target.checked?list.slice(0,capacity).map(i=>i.id):[]))}/>전체 선택</label>
     <div className="max-h-64 overflow-auto">{list.map(item=><label key={item.id} className="flex gap-3 items-center py-2 border-b border-slate-700 text-sm"><input type="checkbox" disabled={saving||(!selected.has(item.id)&&selected.size>=capacity)} checked={selected.has(item.id)} onChange={()=>{const next=new Set(selected);if(next.has(item.id))next.delete(item.id);else next.add(item.id);setSelected(next);}}/><span className="break-all">{item.name}<small className="block text-slate-400">{item.folderName}</small></span></label>)}</div></>}
   </>}
   {error&&<p role="alert" className="my-2 text-rose-300">{error}</p>}
   <div className="mt-5 flex flex-wrap justify-end gap-2">
     <Button type="button" variant="outline" disabled={saving} onClick={close}>{status?'중단':'닫기'}</Button>
     {!status&&(!list?<Button type="button" onClick={scan}>등록할 영상 확인</Button>:<Button type="button" disabled={saving||!selected.size||blocked} onClick={apply}>{saving?'저장 중…':selected.size+'개 비공개 초안 등록'}</Button>)}
   </div>
  </dialog>
 </>;
}
