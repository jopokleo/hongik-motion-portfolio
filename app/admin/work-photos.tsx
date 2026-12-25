'use client';
import {useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Check,ImagePlus,Star,Trash2,Undo2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import type {Project} from '@/lib/domain';
import {chooseCover,filterPhotos,movePhoto} from '@/lib/project-photos';

type Photos=Pick<Project,'images'|'cover'|'coverAlt'|'thumbnail'>;
type Props={
  work:Project;url:(s:string)=>string;change:(p:Partial<Project>)=>void;
  append:(files:FileList|null)=>void;replace:(i:number,file:File)=>Promise<boolean>;
  confirm:(options:{title:string;body:string;action:()=>void})=>void;
};
export default function WorkPhotos({work,url,change,append,replace,confirm}:Props){
  const {images,cover,coverAlt,thumbnail}=work;
  const [picks,setPicks]=useState<number[]>([]);
  const [history,setHistory]=useState<Photos[]>([]);
  const drag=useRef<number|null>(null);
  const count=images.length;
  const selected=picks.filter(i=>i<count);
  const remember=()=>setHistory(old=>[...old.slice(-9),{images,cover,coverAlt,thumbnail}]);
  function toggle(i:number){setPicks(selected.includes(i)?selected.filter(n=>n!==i):[...selected,i]);}
  function move(from:number,to:number){
    if(from===to)return;
    remember();change({images:movePhoto(images,from,to)});setPicks([]);
  }
  function remove(indices:number[],keep=false){
    const next=filterPhotos(work,indices,keep);
    const total=count-next.images.length;
    if(!total)return;
    confirm({title:'사진 '+total+'장을 이 작품에서 제거할까요?',
      body:(cover&&cover!==next.cover?(next.cover?'첫 번째 남은 사진이 대표 이미지가 됩니다. ':'기본 표지가 표시됩니다. '):'')+'다른 작품에는 영향을 주지 않습니다. 변경 내용을 저장해야 사이트에 반영됩니다.',
      action:()=>{remember();change({images:next.images,cover:next.cover,coverAlt:next.coverAlt,thumbnail:next.thumbnail});setPicks([]);}
    });
  }
  function edit(i:number,patch:Partial<Project['images'][number]>){
    change({images:images.map((row,n)=>i===n?{...row,...patch}:row)});
  }
  return <div className="editor-section">
    <div className="section-title"><h3>작업 사진 <span>{count} / 40</span></h3>
      {count<40&&<label className="upload-button"><ImagePlus size={16}/>사진 추가<input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={e=>{append(e.target.files);e.target.value='';setPicks([]);setHistory([]);}}/></label>}
    </div>
    <p className="field-hint">사진을 눌러 여러 장을 선택하세요. 별표로 대표 이미지를 지정하고 드래그하거나 화살표로 순서를 바꿀 수 있습니다.</p>
    <div className="flex flex-wrap items-center gap-2 my-4">
      <span aria-live="polite" className="text-sm text-blue-200">{selected.length}장 선택</span>
      {count>0&&<Button size="sm" variant="outline" onClick={()=>setPicks(selected.length===count?[]:images.map((_,i)=>i))}>{selected.length===count?'선택 해제':'전체 선택'}</Button>}
      {count>6&&<Button size="sm" variant="outline" onClick={()=>setPicks([0,1,2,3,4,5])}>첫 6장 선택</Button>}
      {selected.length>0&&selected.length<count&&<><Button size="sm" variant="ghost" onClick={()=>setPicks([])}>선택 해제</Button><Button size="sm" variant="outline" onClick={()=>remove(selected,true)}>선택만 남기기</Button></>}
      {selected.length>0&&<Button variant="outline" size="sm" className="text-red-300" onClick={()=>remove(selected)}><Trash2 size={14}/>선택 제거</Button>}
      {history.length>0&&<Button size="sm" variant="outline" onClick={()=>{change(history[history.length-1]);setHistory(history.slice(0,-1));setPicks([]);}}><Undo2 size={14}/>되돌리기</Button>}
    </div>
    <div className="studio-frames">
      {images.map((item,i)=>{
        const main=cover===item.src,checked=selected.includes(i);
        return <div key={item.src+'-'+i} className="min-w-0" onDragOver={e=>{if(drag.current!==null)e.preventDefault();}} onDrop={e=>{e.preventDefault();if(drag.current!==null)move(drag.current,i);drag.current=null;}}>
          <button type="button" className="studio-frame w-full" style={{display:'block',outline:checked?'2px solid #83baff':'none',outlineOffset:2}}
            draggable onDragStart={e=>{drag.current=i;e.dataTransfer.setData('text/plain',String(i));}} onDragEnd={()=>{drag.current=null;}}
            aria-label={'사진 '+(i+1)+' 선택'} aria-pressed={checked} onClick={()=>toggle(i)}>
            <img src={url(item.src)} loading="lazy" draggable={false} alt={item.alt||'작업 사진 '+(i+1)}/>
            <span>{String(i+1).padStart(2,'0')}</span>
            {main&&<b><Star size={13} fill="currentColor"/>대표</b>}
            <i style={{position:'absolute',top:7,left:7,width:20,height:20,display:'grid',placeItems:'center',border:'1px solid white',borderRadius:5,background:checked?'#2464c9':'#0008'}}>{checked&&<Check size={15}/>}</i>
          </button>
          <div className="flex flex-wrap items-center justify-between gap-1 mt-2">
            <Button variant={main?'default':'outline'} size="sm" aria-pressed={main} disabled={main} onClick={()=>{remember();change(chooseCover(item));}}><Star size={14}/>{main?'대표':'대표 지정'}</Button>
            <div className="flex gap-1">
              <button type="button" className="p-1 disabled:opacity-30" disabled={!i} aria-label={'사진 '+(i+1)+' 앞으로'} onClick={()=>move(i,i-1)}><ArrowLeft size={17}/></button>
              <button type="button" className="p-1 disabled:opacity-30" disabled={i===count-1} aria-label={'사진 '+(i+1)+' 뒤로'} onClick={()=>move(i,i+1)}><ArrowRight size={17}/></button>
            </div>
          </div>
          <details className="my-2 text-sm"><summary className="cursor-pointer text-blue-200 py-1">수정 · 교체 · 제거</summary>
            <div className="grid gap-2 py-2">
              <Input aria-label={'사진 '+(i+1)+' 설명'} maxLength={500} value={item.alt} placeholder="이미지 설명" onChange={e=>edit(i,{alt:e.target.value})}/>
              <Input aria-label={'사진 '+(i+1)+' 캡션'} maxLength={1000} value={item.caption} placeholder="사진 아래 캡션" onChange={e=>edit(i,{caption:e.target.value})}/>
              <a href={url(item.src)} target="_blank" rel="noreferrer" className="underline">원본 크게 보기 ↗</a>
              <label className="upload-button">이미지 교체<input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(f&&await replace(i,f)){remember();setPicks([]);}}}/></label>
              <Button size="sm" variant="ghost" className="text-red-300" onClick={()=>remove([i])}><Trash2 size={14}/>사진 제거</Button>
            </div>
          </details>
        </div>;
      })}
    </div>
    {!count&&<p className="field-hint">사진을 추가하면 여기서 바로 대표 이미지를 고를 수 있습니다.</p>}
  </div>;
}
