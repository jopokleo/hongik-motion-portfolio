'use client';
import {useEffect,useRef,useState} from 'react';
import BatchImport from './batch-import';
import {previewUrl} from './mybox-sample';
import type {BatchProps} from '@/lib/mybox-batch';
import {Folder,Film,RefreshCw,ChevronRight,FolderOpen} from 'lucide-react';
import {Button} from '@/components/ui/button';
import type {MyboxCatalog} from '@/lib/mybox';

type Place={name:string;id:string};
type Item=Place & {folder:boolean;size:number};
function previewLink(id:string,catalog:MyboxCatalog|null){
  if(!catalog)return '';
  try{
    const [owner,file,type]=atob(id).split('|');
    const parent=catalog.list[file];
    if(owner!==catalog.owner||type!=='F'||!/^\d+$/.test(file)||!parent)return '';
    const key=(n:string,t:string)=>btoa([owner,n,t,catalog.group].join('|'));
    const url=new URL('https://mybox.naver.com/share/list/viewer/'+key(file,'F'));
    url.search=new URLSearchParams({shareKey:catalog.share,resourceKey:key(parent,'D'),sortKey:'create',orderKey:'desc'}).toString();
    return url.href;
  }catch{return '';}
}
function Thumb({id}:{id:string}){
  const ref=useRef<HTMLCanvasElement>(null);
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    const canvas=ref.current!;
    const observer=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting)return;
      observer.disconnect();
      const v=document.createElement('video');
      const stop=()=>{v.onloadeddata=null;v.onerror=null;v.removeAttribute('src');v.load();};
      const timer=setTimeout(stop,12000);
      cleanup=()=>{clearTimeout(timer);stop();};
      v.muted=true;v.playsInline=true;v.preload='auto';
      v.onloadeddata=()=>{
        const scale=Math.min(canvas.width/v.videoWidth,canvas.height/v.videoHeight);
        const w=v.videoWidth*scale,h=v.videoHeight*scale;
        canvas.getContext('2d')?.drawImage(v,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
        setReady(true);cleanup();
      };
      v.onerror=()=>cleanup();
      v.src=previewUrl(id);
    });
    let cleanup=()=>{};
    observer.observe(canvas);
    return ()=>{observer.disconnect();cleanup();};
  },[id]);
  return <span className="relative grid place-items-center bg-black rounded overflow-hidden">
    {!ready&&<Film className="absolute text-slate-500"/>}
    <canvas width={320} height={180} ref={ref} className="relative w-full"/>
  </span>;
}
export default function MyboxPicker({catalog,pick,disabled,batch}:{batch:BatchProps;catalog:MyboxCatalog|null;pick:(id:string,name:string,url:string)=>boolean;disabled:boolean}){
  const [path,setPath]=useState<Place[]>([{name:'내 파일',id:''}]);
  const [open,setOpen]=useState(false),[loading,setLoading]=useState(false);
  const [items,setItems]=useState<Item[]>([]),[next,setNext]=useState(''),[error,setError]=useState(''),[query,setQuery]=useState('');
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  async function load(to:Place[],cursor=''){
    request.current?.abort();
    const c=new AbortController();request.current=c;
    setOpen(true);setLoading(true);setError('');
    if(!cursor){setPath(to);setItems([]);setNext('');setQuery('');}
    try{
      const r=await fetch('/api/admin/mybox/browse',{method:'POST',headers:{'Content-Type':'application/json','X-Portfolio-Editor':'1'},body:JSON.stringify({folder:to[to.length-1].id,cursor}),signal:c.signal});
      const data=await r.json() as {items:Item[];next:string;error?:string};
      if(!r.ok)throw Error(data.error||'폴더를 열 수 없습니다.');
      if(c.signal.aborted)return;
      setItems(prev=>cursor?[...prev,...data.items]:data.items);setNext(data.next);
    }catch(e){if(!c.signal.aborted)setError((e as Error).message);}
    finally{if(!c.signal.aborted)setLoading(false);}
  }
  const shown=items.filter(item=>item.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="mb-5">
    <Button type="button" disabled={disabled} aria-expanded={open} onClick={()=>open?setOpen(false):items.length?setOpen(true):void load(path)}><FolderOpen size={17}/>{open?'탐색기 닫기':'MYBOX 영상 선택 · 초안 만들기'}</Button>
    {open&&<div className="mt-3 rounded-xl border border-slate-700 p-3 text-sm">
      <div className="flex flex-wrap gap-2 items-center mb-3">{path.map((p,i)=><button type="button" className="flex gap-1 items-center text-sky-200 break-all hover:underline" key={p.id} onClick={()=>load(path.slice(0,i+1))}>{i>0&&<ChevronRight size={14}/>}{p.name}</button>)}
      <button type="button" className="ml-auto p-1" aria-label="폴더 새로고침" onClick={()=>load(path)}><RefreshCw size={16}/></button></div>
      <BatchImport key={path[path.length-1].id} {...batch} folder={path[path.length-1]} blocked={batch.blocked||disabled||loading}/>
      <input type="search" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" placeholder="불러온 폴더와 영상에서 검색" aria-label="폴더와 영상 검색" value={query} onChange={e=>setQuery(e.target.value)}/>
      <p className="my-3 text-xs leading-5 text-slate-400">소개를 자동으로 쓰려면 위의 ‘이 폴더 일괄 등록’을 누르세요. 아래에서 영상 하나를 누르면 기존 방식으로 사진 6장을 추출합니다.</p>
      <div className="grid gap-2 overflow-y-auto max-h-96" style={{gridTemplateColumns:'repeat(auto-fill,minmax(min(135px,100%),1fr))'}}>
        {shown.map(item=>{
          const link=item.folder?'':previewLink(item.id,catalog);
          return <button type="button" key={item.id} disabled={disabled||loading} className="text-left bg-slate-900 rounded-lg p-2 border border-slate-700 hover:border-sky-400 focus-visible:border-sky-400" onClick={()=>{
            if(item.folder)void load([...path,item]);
            else if(pick(item.id,item.name,link))setOpen(false);
          }}>
            {item.folder?<Folder size={22} className="text-sky-300"/>:<Thumb id={item.id}/>}
            <span className="block break-all mt-1">{item.name}</span>
            {!item.folder&&<span className="block mt-1 text-xs text-slate-400">{(item.size/1048576).toFixed(1)} MB · <span className={link?'text-emerald-300':''}>{link?'공유 연결':'원본 연결'}</span></span>}
          </button>;
        })}
      </div>
      {loading?<p role="status">폴더 불러오는 중…</p>:error?<p role="alert" className="text-rose-300">{error}</p>:!shown.length&&<p>{next?'다음 목록도 확인해 주세요.':'표시할 폴더나 영상이 없습니다.'}</p>}
      {next&&<Button type="button" variant="outline" disabled={loading} onClick={()=>load(path,next)}>더 보기</Button>}
    </div>}
  </div>;
}
