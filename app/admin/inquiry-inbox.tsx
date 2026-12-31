'use client';
import {useEffect,useState} from 'react';
import {RefreshCw,Trash2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Textarea} from '@/components/ui/textarea';
import {responseData} from './upload-client';
import type {InquiryFormSettings} from '@/lib/inquiry-form';
import InquiryFormDialog from './inquiry-form-dialog';

type Inquiry={id:number;author:string;contact:string;title:string;topic:string;message:string;
  created_at:string;reply:string;replied_at:string|null;version:number};
type Page={items:Inquiry[];total:number;page:number;limit:number;form:InquiryFormSettings};
const endpoint='/api/admin/inquiries';
const when=(s:string)=>new Date(s).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'});

export default function InquiryInbox({disabled,onBusy,onEditing}:{disabled:boolean;onBusy:(busy:boolean)=>void;onEditing:(dirty:boolean)=>void}){
  const [page,setPage]=useState(1),[refresh,setRefresh]=useState(0);
  const [result,setResult]=useState<Page|null>(null);
  const [id,setId]=useState<number|null>(null),[reply,setReply]=useState('');
  const [loading,setLoading]=useState(true),[error,setError]=useState(''),[message,setMessage]=useState('');
  const active=result?.items.find(i=>i.id===id);
  const locked=disabled||loading;
  const pages=result?Math.ceil(result.total/result.limit):0;
  const editing=!!active&&reply!==active.reply;
  useEffect(()=>{
    onEditing(editing);
    return()=>onEditing(false);
  },[editing,onEditing]);
  useEffect(()=>{
    const c=new AbortController();
    setLoading(true);setError('');
    fetch(endpoint+'?page='+page,{cache:'no-store',signal:c.signal}).then(res=>responseData<Page>(res)).then(data=>{
      if(c.signal.aborted)return;
      if(!data.items.length&&page>1){setPage(page-1);return;}
      setResult(data);
    }).catch(e=>{if(!c.signal.aborted)setError(e.message);}).finally(()=>{if(!c.signal.aborted)setLoading(false);});
    return()=>c.abort();
  },[page,refresh]);
  function leave(){
    if(editing&&!window.confirm('작성 중인 답변을 버릴까요?'))return false;
    setId(null);setReply('');setMessage('');setError('');return true;
  }
  async function submit(action:'delete'|'reply'){
    if(locked||!active)return;
    if(action==='delete'&&!window.confirm('문의 #'+active.id+'의 내용과 답변을 영구 삭제할까요? 이 작업은 되돌릴 수 없습니다.'))return;
    setError('');setMessage('');onBusy(true);
    try{
      const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Portfolio-Editor':'1'},
        body:JSON.stringify({action,id:active.id,version:active.version,...(action==='reply'?{reply:reply.trim()}:{})})});
      await responseData(res);
      if(action==='delete'){setId(null);setReply('');setMessage('문의를 삭제했습니다.');}
      else {setReply(reply.trim());setMessage('비공개 답변을 저장했습니다.');}
      setRefresh(v=>v+1);
    }catch(e){setError((e as Error).message);}
    finally{onBusy(false);}
  }
  return <section className="admin-panel inbox" aria-label="문의 관리">
    <div className="editor-title"><div><p className="admin-eyebrow">INQUIRIES</p><h2>문의 게시판 {result&&'· '+result.total+'건'}</h2></div>
      <div className="inbox-tools">
        {result?.form&&<InquiryFormDialog value={result.form} disabled={locked} onBusy={onBusy}
          onSaved={form=>{setResult({...result,form});setMessage('새 문의에 적용할 작성 양식을 저장했습니다.');}}/>}
        <Button type="button" size="sm" disabled={locked} variant="outline" onClick={()=>{if(leave())setRefresh(v=>v+1);}}><RefreshCw size={15}/>새로고침</Button>
      </div>
    </div>
    <p className="panel-description">모든 문의를 열람할 수 있습니다. 답변은 작성자가 글 비밀번호로 확인하며 이메일은 발송되지 않습니다.</p>
    {error&&<p className="storage-warning" role="alert">{error}</p>}
    {message&&<p className="storage-status" role="status">{message}</p>}
    {loading&&<p role="status">문의 목록을 불러오는 중입니다.</p>}
    {result&&!result.total&&<p className="inbox-empty">접수된 문의가 없습니다.</p>}
    {result?.items.map(item=><div key={item.id} className="inbox-item">
      <button className="inbox-title" type="button" disabled={locked} aria-expanded={id===item.id} onClick={()=>{
        if(leave()&&id!==item.id){setId(item.id);setReply(item.reply);}
      }}>
        <span className={item.reply?'origin-tag auto':'origin-tag'}>{item.reply?'답변 완료':'접수'}</span>
        <span><strong>#{item.id} · {item.title}</strong><small>{item.topic} · {item.author} · {when(item.created_at)}</small></span>
        <span>{id===item.id?'접기':'열기'}</span>
      </button>
      {id===item.id&&<div className="inbox-detail">
        {item.contact&&<p>회신 이메일 · {item.contact}</p>}
        <p>{item.message}</p>
        <label htmlFor="reply">비공개 답변 {item.replied_at&&' · '+when(item.replied_at)}</label>
        <Textarea id="reply" disabled={locked} rows={5} maxLength={3000} placeholder="작성자에게 전달할 답변을 입력하세요." value={reply} onChange={e=>setReply(e.target.value)}/>
        <div className="inbox-actions">
          <Button type="button" disabled={locked} variant="ghost" className="danger-button" onClick={()=>submit('delete')}><Trash2 size={14}/>문의 삭제</Button>
          <Button type="button" disabled={locked||!reply.trim()||reply.trim()===item.reply} onClick={()=>submit('reply')}>{item.reply?'답변 수정':'답변 등록'}</Button>
        </div>
      </div>}
    </div>)}
    {pages>1&&<div className="inbox-paging">
      <Button variant="outline" disabled={locked||page===1} onClick={()=>{if(leave())setPage(page-1);}}>이전</Button>
      {page} / {pages}
      <Button variant="outline" disabled={locked||page===pages} onClick={()=>{if(leave())setPage(page+1);}}>다음</Button>
    </div>}
  </section>;
}
