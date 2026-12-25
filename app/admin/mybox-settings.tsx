'use client';
import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {responseData} from './upload-client';

type State={source:'env'|'saved'|'none';configured:boolean;invalid:boolean;verified:string|null;expires:string|null;today:string};
const endpoint='/api/admin/mybox/connection';
export default function MyboxSettings({close,changed}:{close:()=>void;changed:(ok:boolean)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const password=useRef<HTMLInputElement>(null);
  const [status,setStatus]=useState<State|null>(null);
  const [busy,setBusy]=useState(true);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [expires,setExpires]=useState('');
  const [confirm,setConfirm]=useState(false);
  function apply(s:State){setStatus(s);changed(s.configured);}
  async function load(){
    const s=await responseData<State>(await fetch(endpoint,{cache:'no-store'}));
    apply(s);
  }
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    load().catch(e=>setError(e.message)).finally(()=>setBusy(false));
    return ()=>el.close();
  },[]);
  async function run(action:'connect'|'disconnect'|'check'){
    setBusy(true);setError('');setMessage('');
    try{
      const body=action==='connect'?{action,token:password.current?.value.trim(),expires}:{action};
      const res=await fetch(endpoint,{method:'POST',cache:'no-store',redirect:'error',
        headers:{'Content-Type':'application/json','X-Portfolio-Editor':'1'},body:JSON.stringify(body)});
      const next=await responseData<State>(res);
      apply(next);
      if(password.current)password.current.value='';
      setExpires('');setConfirm(false);
      setMessage(action==='disconnect'?'연결을 해제했습니다. 기존 작품과 사진은 유지됩니다.':action==='check'?'네이버 인증에 성공했습니다.':'연결했습니다. 모든 기기에서 사용할 수 있습니다.');
    }catch(e){
      setError((e instanceof Error?e.message:'연결 실패')+(action==='connect'?' 기존 연결은 변경하지 않았습니다.':''));
      if(action==='check')await load().catch(()=>{});
    }finally{setBusy(false);}
  }
  const linked=status&&status.source!=='none';
  const days=status?.expires?Math.ceil((Date.parse(status.expires)-Date.parse(status.today))/86400000):null;
  return <dialog ref={dialog} aria-labelledby="mybox-heading" onCancel={e=>{e.preventDefault();if(!busy)close();}}
    style={{margin:'auto',background:'#101a2c',color:'#edf3ff',width:'min(510px,94vw)',maxHeight:'90dvh',border:'1px solid #354866',padding:'clamp(18px,4vw,30px)',borderRadius:16}} className="backdrop:bg-black/70">
    <header className="flex items-center justify-between gap-3">
      <h2 id="mybox-heading" className="text-xl font-semibold">MYBOX 연결 설정</h2>
      <Button variant="ghost" disabled={busy} onClick={close}>닫기</Button>
    </header>
    <div className="grid gap-2 my-4 rounded-lg p-4" style={{background:'#0a1221'}}>
      <strong style={{color:status?.configured?'#83e4c2':'#b7c9ef'}}>{!status?(busy?'확인 중…':'확인 필요'):status.invalid?'재인증 필요':status.source==='env'?'서버 설정 사용 중':linked?'토큰 저장됨':'연결 안 됨'}</strong>
      {status?.verified&&<small>마지막 인증 성공 · {new Date(status.verified).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} (한국 시간)</small>}
      {days!==null&&<p className="text-sm" style={{color:days<=7?'#ffd192':'#adbed8'}}>입력한 만료일 · {status?.expires} {days<=0?' · 토큰을 확인하세요.': ' · '+days+'일 남음'}</p>}
      {linked&&!confirm&&<div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>run('check')}>연결 테스트</Button><Button size="sm" variant="ghost" disabled={busy} onClick={()=>setConfirm(true)}>연결 해제</Button></div>}
      {confirm&&<><p className="text-sm">모든 기기에서 원본 자동 불러오기를 중지합니다. {status?.source==='env'?'Cloudflare의 기존 비밀 값은 별도로 관리하세요.':'서버에 저장한 토큰은 삭제됩니다.'} 토큰 자체는 네이버에서 폐기할 수 있습니다.</p>
        <div className="flex gap-2"><Button size="sm" disabled={busy} onClick={()=>run('disconnect')}>해제하기</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>setConfirm(false)}>취소</Button></div></>}
    </div>
    {!confirm&&<form autoComplete="off" onSubmit={e=>{e.preventDefault();if(!busy)void run('connect');}}>
      <label className="grid gap-2 text-sm">{linked?'새 토큰으로 교체':'개인 액세스 토큰'}
        <Input ref={password} required type="password" disabled={busy} autoComplete="new-password" spellCheck={false} placeholder="네이버에서 발급한 토큰 붙여넣기"/>
      </label>
      <label className="grid gap-2 text-sm my-4">만료일 알림용 날짜 (선택)
        <Input type="date" disabled={busy} min={status?.today} value={expires} onChange={e=>setExpires(e.target.value)}/>
      </label>
      <p className="text-sm leading-6 text-slate-300">저장 공간 조회로 인증한 뒤 서버에 암호화해 저장합니다. 등록된 원본 영상을 불러와 장면을 추출할 때 사용합니다.</p>
      <a className="inline-block my-3 text-sm underline text-blue-200" href="https://developers.mybox.naver.com/getting-started" target="_blank" rel="noopener noreferrer">네이버 토큰 발급 안내 ↗</a>
      <Button className="w-full" type="submit" disabled={busy}>{busy?'확인 중…':linked?'확인 후 토큰 교체':'연결 테스트 후 저장'}</Button>
    </form>}
    {error&&<p className="mt-3 text-red-300" role="alert">{error}</p>}
    {message&&<p className="mt-3 text-emerald-300" role="status">{message}</p>}
  </dialog>;
}
