'use client';
import {useEffect,useRef,useState,type MouseEvent,type PointerEvent} from 'react';
import {Check,FolderOpen,FolderPlus,FolderInput,ImagePlus,Images,Minus,Pencil,Plus,Search,Trash2,X} from 'lucide-react';
import {toast} from 'sonner';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogTitle,DialogDescription,DialogFooter} from '@/components/ui/dialog';
import type {Portfolio,Project} from '@/lib/domain';
import {dissolveGroup,groupIssue,moveWorks,selectRange,ungrouped,type WorkFilter,type workView} from '@/lib/work-groups';

type Props={
  data:Portfolio;view:ReturnType<typeof workView>;filter:WorkFilter;selected?:string;
  busy:boolean;pending:boolean;
  change:(data:Portfolio)=>void;onFilter:(value:WorkFilter)=>void;onOpen:(id:string)=>void;
  add:()=>void;onDelete:(works:Project[],clear:()=>void)=>void;
  photos:(works:Project[],clear:()=>void)=>void;
  preview:(p:Project)=>string;url:(path:string)=>string;
};
type Mode='new'|'move'|'edit'|'dissolve';
type Drag={pointer:number;start:number;y:number;last:number;active:boolean;frame:number;base:Set<string>};

export default function WorkList(props:Props){
  const {data,view,filter,selected,busy,pending,onOpen,preview,url}=props;
  const {visible,totals,paths,counts}=view;
  const [checks,setChecks]=useState(new Set<string>());
  const [mode,setMode]=useState<Mode|null>(null);
  const [name,setName]=useState(''),[parent,setParent]=useState(''),[target,setTarget]=useState('');
  const [error,setError]=useState('');
  const list=useRef<HTMLDivElement>(null),anchor=useRef<string|null>(null);
  const drag=useRef<Drag|null>(null),suppress=useRef(false);
  const groups=data.adminGroups??[],current=groups.find(g=>g.id===filter.group);
  const picked=visible.filter(p=>checks.has(p.id));
  const count=picked.length,all=count>0&&count===visible.length;
  const eligible=picked.filter(p=>p.myboxResource&&p.autoImport&&!p.published&&p.images.length<6);
  const options=Array.from(paths,([id,path])=><option value={id} key={id}>{path}</option>);

  function clear(){setChecks(new Set());anchor.current=null;}
  useEffect(()=>{clear();},[filter]);
  function update(patch:Partial<WorkFilter>){
    clear();props.onFilter({...filter,...patch});
    if(list.current)list.current.scrollTop=0;
  }
  function open(which:Mode){
    setName(which==='edit'?current?.name??'':'');
    setParent(which==='edit'?current?.parentId??'':current?.id??'');
    setTarget(groups.length?'':'_new');
    setError('');setMode(which);
  }
  function apply(){
    if(!mode||busy)return;
    const ids=new Set(picked.map(p=>p.id));
    let next=data,focus=filter.group;
    if(mode==='dissolve'&&current){
      next=dissolveGroup(data,current);
      focus=current.parentId??'';
    }else if(mode==='move'&&target!=='_new'){
      if(!target||!count)return;
      next=moveWorks(data,ids,target===ungrouped?null:target);
    }else{
      if(!name.trim()){setError('그룹 이름을 입력해 주세요.');return;}
      const editing=mode==='edit'&&current;
      const group={id:editing?current.id:'group-'+crypto.randomUUID(),name:name.trim(),parentId:parent||null};
      const adminGroups=editing?groups.map(g=>g.id===group.id?group:g):[...groups,group];
      next={...data,adminGroups};
      if(!editing&&count)next=moveWorks(next,ids,group.id);
      if(mode!=='move')focus=group.id;
    }
    const issue=groupIssue(next.adminGroups??[]);
    if(issue){setError(issue);return;}
    props.change(next);setMode(null);
    if(focus!==filter.group)update({group:focus,query:'',origin:'all'});
    else clear();
    toast.success(mode==='move'||(mode==='new'&&count)?count+'개 작품을 이동했습니다.':'그룹을 정리했습니다. 변경 내용을 저장해 주세요.');
  }

  function stop(){
    if(drag.current)cancelAnimationFrame(drag.current.frame);
    drag.current=null;
  }
  useEffect(()=>{window.addEventListener('blur',stop);return()=>{window.removeEventListener('blur',stop);stop();};},[]);
  function start(e:PointerEvent<HTMLDivElement>,index:number){
    suppress.current=false;
    if(busy||e.button!==0||!e.isPrimary||e.pointerType==='touch')return;
    const button=(e.target as HTMLElement).closest('button');
    if(!button)return;
    button.setPointerCapture(e.pointerId);
    drag.current={pointer:e.pointerId,start:index,y:e.clientY,last:-1,active:false,frame:0,base:checks};
  }
  function paint(d:Drag,finish=false){
    const box=list.current;
    if(!box||drag.current!==d)return;
    const bounds=box.getBoundingClientRect();
    const top=Math.max(0,bounds.top),bottom=Math.min(window.innerHeight,bounds.bottom);
    const margin=32;
    const speed=d.y<top+margin?d.y-top-margin:d.y>bottom-margin?d.y-bottom+margin:0;
    const before=box.scrollTop;
    if(speed&&!finish)box.scrollTop+=Math.max(-18,Math.min(18,speed*.45));
    const y=Math.max(top+2,Math.min(bottom-2,d.y));
    // Rows have variable heights. Only check a few bounds per frame even for 500 works.
    let low=0,high=box.children.length-1;
    while(low<high){
      const mid=(low+high)>>1;
      if(box.children[mid].getBoundingClientRect().bottom>=y)high=mid;
      else low=mid+1;
    }
    if(d.last!==low&&visible[low]){
      d.last=low;
      setChecks(selectRange(visible,d.base,d.start,low,!d.base.has(visible[d.start].id)));
    }
    d.frame=box.scrollTop!==before&&!finish?requestAnimationFrame(()=>paint(d)):0;
  }
  function track(e:PointerEvent<HTMLDivElement>){
    const d=drag.current;
    if(!d||e.pointerId!==d.pointer||busy)return;
    if(!d.active&&Math.abs(e.clientY-d.y)<5)return;
    d.y=e.clientY;
    if(!d.active){
      d.active=suppress.current=true;
      anchor.current=visible[d.start].id;
    }
    if(!d.frame)d.frame=requestAnimationFrame(()=>paint(d));
  }
  function finish(e:PointerEvent<HTMLDivElement>){
    const d=drag.current;
    if(d?.active){
      cancelAnimationFrame(d.frame);d.y=e.clientY;paint(d,true);
    }
    stop();
  }
  function click(e:MouseEvent,index:number,checkbox=false){
    if(suppress.current&&e.detail){suppress.current=false;return;}
    const id=visible[index].id;
    const from=e.shiftKey?visible.findIndex(p=>p.id===anchor.current):-1;
    if(checkbox||e.shiftKey||e.metaKey||e.ctrlKey){
      setChecks(selectRange(visible,checks,from<0?index:from,index,from>=0||!checks.has(id)));
    }else onOpen(id);
    if(from<0)anchor.current=id;
  }

  return <section className="admin-worklist" aria-label="작품 목록" onKeyDown={e=>{if(e.key==='Escape'&&!mode)clear();}}>
    <div className="list-heading"><h2>작품 목록</h2><Button size="sm" onClick={props.add} disabled={busy}><Plus size={16}/>작품 추가</Button></div>
    <div className="work-origins" role="group" aria-label="등록 방식 필터">
      {(['all','auto','manual'] as const).map(key=><button key={key} type="button" disabled={busy} aria-pressed={filter.origin===key}
        onClick={()=>update({origin:key})}>{{all:'전체',auto:'자동',manual:'수동'}[key]} {totals[key]}</button>)}
    </div>
    <div className="wl-tools">
      <div className="wl-groups">
        <label className="wl-field"><FolderOpen size={15}/>
          <select aria-label="작품 그룹" title={paths.get(filter.group)} disabled={busy} value={filter.group} onChange={e=>update({group:e.target.value})}>
            <option value="">모든 그룹 ({counts.get('')})</option>
            <option value={ungrouped}>미분류 ({counts.get(ungrouped)??0})</option>
            {Array.from(paths,([id,label])=><option value={id} key={id}>{label} ({counts.get(id)})</option>)}
          </select>
        </label>
        <button type="button" disabled={busy} className="wl-tool" onClick={()=>open('new')} title={current?'하위 그룹 추가':'그룹 추가'}>
          <FolderPlus size={16}/>{current?'하위 그룹':'그룹 추가'}</button>
        {current&&<button type="button" disabled={busy} className="wl-tool" onClick={()=>open('edit')} aria-label="그룹 관리" title="그룹 이름 변경 · 위치 변경 · 해제"><Pencil size={14}/></button>}
      </div>
      <label className="wl-field"><Search size={15}/><input type="search" aria-label="작품 검색" value={filter.query}
        disabled={busy} placeholder="작품명, 파일명, 폴더 검색" onChange={e=>update({query:e.target.value})}/></label>
      <div className="wl-bulk">
        <button type="button" className="wl-all" disabled={busy||!visible.length} role="checkbox" aria-checked={all?true:count?'mixed':false}
          aria-label="현재 목록 전체 선택" onClick={()=>{if(all)clear();else setChecks(new Set(visible.map(p=>p.id)));}}>
          <span className="wl-check">{all?<Check size={13}/>:count?<Minus size={13}/>:null}</span>{count?count+'개':'전체 선택'}</button>
        {count?<><button type="button" className="wl-clear" onClick={clear} disabled={busy} aria-label="선택 해제" title="선택 해제"><X size={14}/></button>
          {!!eligible.length&&<button type="button" className="wl-tool" disabled={busy||pending}
            aria-label={'비공개 초안 '+eligible.length+'개 · 사진 6장 채우기'} title={'비공개 초안 '+eligible.length+'개 · 사진 6장 채우기'}
            onClick={()=>props.photos(eligible,clear)}><Images size={14}/>사진 6장</button>}
          <button type="button" className="wl-tool" disabled={busy} onClick={()=>open('move')} aria-label="그룹 이동"><FolderInput size={14}/>이동</button>
          <button type="button" className="wl-tool wl-danger" disabled={busy||pending} onClick={()=>props.onDelete(picked,clear)} aria-label="선택 작품 삭제"><Trash2 size={14}/>삭제</button>
        </>:<small>드래그로 여러 개 선택</small>}
      </div>
    </div>
    <div className="work-list-items" ref={list} onPointerMove={track} onPointerUp={finish} onPointerCancel={stop} onLostPointerCapture={stop}>
      {visible.map((p,i)=><div key={p.id} className={'work-list-item'+(selected===p.id?' selected':'')+(checks.has(p.id)?' wl-checked':'')}
          onPointerDown={e=>start(e,i)}>
        <button type="button" className="wl-pick" role="checkbox" aria-label={(p.title||'새 작품')+' 선택'} disabled={busy}
          aria-checked={checks.has(p.id)} onClick={e=>click(e,i,true)}><span className="wl-check">{checks.has(p.id)&&<Check size={13}/>}</span></button>
        <button type="button" disabled={busy} className="wl-open" onClick={e=>click(e,i)} aria-current={selected===p.id}>
          <span className="work-thumb">{p.cover&&<img key={preview(p)} loading="lazy" draggable={false} decoding="async" src={preview(p)}
            onError={e=>{const original=url(p.cover);if(e.currentTarget.getAttribute('src')!==original)e.currentTarget.src=original;else e.currentTarget.hidden=true;}} alt=""/>}<ImagePlus size={20}/></span>
          <span className="wl-label"><strong>{p.title||'새 작품'}</strong>
            <small><b className={p.autoImport?'origin-tag auto':'origin-tag'}>{p.autoImport?.analysis?(p.published?'AI 작성':'AI 초안'):p.autoImport?'자동':'수동'}</b> {p.published?'공개':'비공개'}{p.featured?' · 메인 노출':''}{p.sample?' · 샘플':''}</small>
            {p.adminGroupId&&p.adminGroupId!==current?.id&&<span className="wl-path" title={paths.get(p.adminGroupId)}>{paths.get(p.adminGroupId)}</span>}
          </span>
        </button>
      </div>)}
      {!visible.length&&<div className="wl-empty">{!data.projects.length?'첫 작품을 추가해 보세요.':'이 조건에 맞는 작품이 없습니다.'}
        {!!data.projects.length&&<button type="button" disabled={busy} onClick={()=>update({origin:'all',group:'',query:''})}>모든 작품 보기</button>}
      </div>}
    </div>
    <Dialog open={!!mode} onOpenChange={v=>{if(!v)setMode(null);}}>
      <DialogContent className="wl-dialog">
        <DialogTitle>{mode==='move'?'선택 작품 '+count+'개 이동':mode==='edit'?'그룹 관리':mode==='dissolve'?'그룹을 해제할까요?':current?'하위 그룹 추가':'그룹 추가'}</DialogTitle>
        <DialogDescription>{mode==='dissolve'?'‘'+current?.name+'’ 그룹만 없어집니다. 작품과 하위 그룹은 한 단계 위로 옮기고, 상위 그룹이 없는 작품은 미분류로 둡니다.':
          '관리자만 볼 수 있습니다. 공개 카테고리와 작품 순서는 유지됩니다.'}</DialogDescription>
        <form onSubmit={e=>{e.preventDefault();apply();}}>
          {mode==='move'&&<label>이동할 그룹<select value={target} onChange={e=>{setTarget(e.target.value);setError('');}}>
            <option value="" disabled>그룹 선택</option><option value="_new">＋ 새 그룹 만들기</option><option value={ungrouped}>미분류</option>{options}</select></label>}
          {mode!=='dissolve'&&(mode!=='move'||target==='_new')&&<>
            <label>그룹 이름<input autoFocus required maxLength={40} value={name} placeholder="예시 · 산업 장비" onChange={e=>{setName(e.target.value);setError('');}}/></label>
            <label>상위 그룹<select value={parent} onChange={e=>{setParent(e.target.value);setError('');}}>
              <option value="">최상위</option>{options.filter(o=>mode!=='edit'||o.props.value!==current?.id)}</select></label>
            {mode==='new'&&!!count&&<p>선택한 작품 {count}개도 새 그룹으로 옮깁니다.</p>}
          </>}
          {error&&<p role="alert" className="text-red-300">{error}</p>}
          <DialogFooter>
            {mode==='edit'&&<Button type="button" variant="ghost" className="mr-auto text-red-300" onClick={()=>{setError('');setMode('dissolve');}}>그룹 해제</Button>}
            <Button type="button" variant="outline" onClick={()=>setMode(null)}>취소</Button>
            <Button type="submit" disabled={busy||(mode==='move'&&!target)}>{mode==='move'?'이동':mode==='edit'?'적용':mode==='dissolve'?'그룹 해제':count?'만들고 이동':'만들기'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </section>;
}
