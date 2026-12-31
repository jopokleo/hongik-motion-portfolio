'use client';
import {useEffect,useState} from 'react';
import {ChevronLeft,ChevronRight,ExternalLink,HardDrive,Loader2,RefreshCw,Trash2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {fileSize,type StorageReport,type MediaUsage} from '@/lib/media-references';
import {responseData} from './upload-client';

const endpoint='/api/admin/storage';
async function getReport(query:string,signal?:AbortSignal){
  const res=await fetch(endpoint+query,{cache:'no-store',signal});
  return responseData<StorageReport>(res);
}
const perPage=16;

export default function StorageManager({revision,blocked,busy}:{revision:number;blocked:boolean;busy:boolean}){
  const [open,setOpen]=useState(false);
  const [report,setReport]=useState<StorageReport|null>(null);
  const [loading,setLoading]=useState(false),[running,setRunning]=useState(false);
  const [query,setQuery]=useState(''),[page,setPage]=useState(0);
  const [checked,setChecked]=useState(new Set<string>());
  const [confirm,setConfirm]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
  const [token,setToken]=useState(0);
  const files=report?.files??[];
  const matched=files.filter(f=>(f.name+' '+f.id).normalize().toLowerCase().includes(query.trim().normalize().toLowerCase()));
  const chosen=matched.filter(f=>checked.has(f.id));
  const bytes=chosen.reduce((n,f)=>n+f.size,0);
  const pages=Math.max(1,Math.ceil(matched.length/perPage));
  const locked=blocked||busy||loading||running||!!error||!report||report.revision!==revision;

  useEffect(()=>{
    if(busy||running)return;
    const c=new AbortController();
    async function scan(){
      setError('');setLoading(true);setConfirm(false);setChecked(new Set());setPage(0);setQuery('');
      try{
        const result=await getReport(open?'?files=1':'',c.signal);
        if(open){
          let after=result.next;
          while(after){
            const next=await getReport('?files=1&after='+encodeURIComponent(after),c.signal);
            if(next.revision!==result.revision||next.unused.count!==result.unused.count||next.next===after)
              throw Error('파일 목록이 바뀌었습니다. 다시 검색해 주세요.');
            result.files.push(...next.files);
            after=next.next;
          }
          if(result.files.length!==result.unused.count)throw Error('파일 목록이 바뀌었습니다. 다시 검색해 주세요.');
        }
        if(!c.signal.aborted)setReport(result);
      }catch(e){
        if(!c.signal.aborted){setReport(null);setError((e as Error).message);}
      }finally{if(!c.signal.aborted)setLoading(false);}
    }
    const timer=setTimeout(scan,open?0:750);
    return()=>{clearTimeout(timer);c.abort();};
  },[revision,open,busy,running,token]);

  async function remove(){
    if(locked||!confirm||!chosen.length)return;
    setRunning(true);setConfirm(false);setStatus('');
    let done=0,freed=0;
    try{
      for(let start=0;start<chosen.length;start+=100){
        setStatus('정리 중 · '+done+' / '+chosen.length+'개');
        const ids=chosen.slice(start,start+100).map(f=>f.id);
        const result=await responseData<MediaUsage>(await fetch(endpoint,{method:'POST',
          headers:{'Content-Type':'application/json','X-Portfolio-Editor':'1'},body:JSON.stringify({revision,ids})}));
        done+=result.count;freed+=result.bytes;
      }
      setStatus('파일 '+done+'개 삭제 완료 · '+fileSize(freed)+' 정리');
    }catch(e){
      setStatus('삭제 확인 '+done+'개 · '+(e as Error).message+' 남은 목록을 확인해 주세요.');
    }finally{setReport(null);setChecked(new Set());setRunning(false);}
  }
  const current=report?.revision===revision?report:null;
  return <>
    <button type="button" className="storage-open" aria-label="이미지 저장 공간" disabled={busy}
      onClick={()=>{setOpen(true);setLoading(true);setStatus('');}}>
      <HardDrive size={16}/><span>이미지 저장 공간</span>
      {current&&<small>{fileSize(current.total.bytes)} · 정리 가능 {fileSize(current.unused.bytes)}</small>}
    </button>
    <Dialog open={open} onOpenChange={v=>{if(!running)setOpen(v);}}>
      <DialogContent className="storage-dialog" showCloseButton={!running}>
        <DialogTitle>이미지 저장 공간</DialogTitle>
        <DialogDescription>포트폴리오에 업로드한 이미지 기준입니다. MYBOX 원본 영상은 제외됩니다.</DialogDescription>
        {report&&<>
          <div className="storage-totals">
            {([['전체',report.total],['사용 중',report.used],['정리 가능',report.unused]] as const).map(([label,usage])=>{
              return <div key={label}><span>{label}</span><strong>{fileSize(usage.bytes)}</strong><small>{usage.count.toLocaleString('ko-KR')}개</small></div>;
            })}
          </div>
          <div className="storage-track" aria-hidden="true">
            <span style={{width:100*report.used.bytes/(report.total.bytes||1)+'%'}}/>
            <span style={{width:100*report.protected.bytes/(report.total.bytes||1)+'%'}}/>
            <span style={{width:100*report.unused.bytes/(report.total.bytes||1)+'%'}}/>
          </div>
          <p className="storage-hint">공개 작품과 비공개 초안의 사진은 보호합니다. 연결되지 않은 파일도 업로드 후 24시간 동안 보호합니다. 현재 {report.protected.count}개 · {fileSize(report.protected.bytes)}</p>
        </>}
        {status&&<p className="storage-status" role="status">{status}</p>}
        {loading&&<p className="storage-status" role="status"><Loader2 size={16} className="animate-spin"/>미사용 이미지 검색 중…</p>}
        {error&&<p role="alert" className="storage-warning">{error}</p>}
        {!loading&&report&&!current&&<p role="alert" className="storage-warning">다른 창에서 작품을 수정했습니다. 관리자 화면을 새로고침한 뒤 다시 확인해 주세요.</p>}
        {blocked&&<p className="storage-warning">변경 사항을 저장하고 진행 중인 전송을 마친 뒤 정리할 수 있습니다.</p>}
        {!loading&&!running&&!confirm&&<>
          <div className="storage-line">
            <strong>미사용 이미지 {report?report.unused.count+'개':''}</strong>
            <button type="button" onClick={()=>{setStatus('');setToken(n=>n+1);}}><RefreshCw size={14}/>다시 검색</button>
          </div>
          {!!files.length&&<>
            <input type="search" className="storage-search" aria-label="미사용 파일 검색" placeholder="파일명 검색" value={query}
              onChange={e=>{setQuery(e.target.value);setPage(0);setChecked(new Set());}}/>
            <div className="storage-line">
              <label><input type="checkbox" disabled={locked||!matched.length} checked={!!matched.length&&chosen.length===matched.length}
                onChange={e=>setChecked(new Set(e.target.checked?matched.map(f=>f.id):[]))}/>검색 결과 전체 선택 ({matched.length})</label>
              {pages>1&&<div className="storage-pages">
                <button aria-label="이전 파일 목록" disabled={!page} onClick={()=>setPage(page-1)}><ChevronLeft size={16}/></button>
                {page+1} / {pages}
                <button aria-label="다음 파일 목록" disabled={page+1===pages} onClick={()=>setPage(page+1)}><ChevronRight size={16}/></button>
              </div>}
            </div>
            <div className="storage-files" key={page}>
              {matched.slice(page*perPage,(page+1)*perPage).map(f=><div className="storage-row" key={f.id}>
                <label><input type="checkbox" disabled={locked} checked={checked.has(f.id)} onChange={e=>{
                  const set=new Set(checked);if(e.target.checked)set.add(f.id);else set.delete(f.id);setChecked(set);
                }}/><span title={f.id}>{f.name||f.id}<small>{new Date(f.created_at).toLocaleDateString('ko-KR')} · {fileSize(f.size)}</small></span></label>
                <a href={'/api/admin/media/'+encodeURIComponent(f.id)} target="_blank" rel="noreferrer" aria-label={(f.name||f.id)+' 미리보기'}>보기 <ExternalLink size={13}/></a>
              </div>)}
              {!matched.length&&<p>검색 결과가 없습니다.</p>}
            </div>
          </>}
          {report&&!files.length&&<p className="storage-hint">지금 정리할 수 있는 파일이 없습니다.</p>}
          <div className="storage-actions">
            <Button size="sm" variant="outline" onClick={()=>setOpen(false)}>닫기</Button>
            <Button size="sm" disabled={locked||!chosen.length} onClick={()=>setConfirm(true)}>
              <Trash2 size={15}/>{chosen.length?chosen.length+'개 정리 · '+fileSize(bytes):'선택 파일 정리'}
            </Button>
          </div>
        </>}
        {confirm&&<div className="storage-confirm">
          <strong>미사용 이미지 {chosen.length}개를 영구 삭제할까요?</strong>
          <p>{fileSize(bytes)}가 서버에서 즉시 삭제됩니다. 되돌릴 수 없습니다. 다른 창에서 편집 중인 사진이 없는지 확인해 주세요.</p>
          <div className="storage-actions">
            <Button size="sm" variant="outline" onClick={()=>setConfirm(false)}>취소</Button>
            <Button size="sm" variant="destructive" disabled={locked} onClick={remove}>영구 삭제</Button>
          </div>
        </div>}
      </DialogContent>
    </Dialog>
  </>;
}
