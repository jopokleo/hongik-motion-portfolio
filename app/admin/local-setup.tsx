'use client';
import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {localWriter} from './local-writer';

export default function LocalSetup(){
  const [checking,setChecking]=useState(false),[message,setMessage]=useState('');
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  async function check(){
    const c=new AbortController();controller.current=c;
    setChecking(true);setMessage('');
    try{
      await localWriter(c.signal,()=>{});
      setMessage('연결 완료 · Qwen3.5 9B · 클라우드 꺼짐');
    }catch(e){if(!c.signal.aborted)setMessage((e as Error).message);}
    finally{setChecking(false);}
  }
  return <div className="draft-setup">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong>Ollama · 내 PC에서만 분석</strong>
      <Button variant="outline" size="sm" type="button" disabled={checking} onClick={check}>{checking?'확인 중…':'PC 연결 확인'}</Button>
    </div>
    {message&&<p role="status">{message}</p>}
    <details className="mt-2">
      <summary>처음 사용하시나요? 윈도우 설정 및 실행 파일</summary>
      <p>1. <a href="https://ollama.com/download/windows" target="_blank" rel="noreferrer">Ollama 윈도우 버전</a>을 설치합니다.</p>
      <p>2. <a href="/Portfolio-Local-AI-Windows.zip" download>전용 실행 파일 받기</a>를 눌러 압축을 풀고 <code>Portfolio-Local-AI.cmd</code>를 실행합니다. 처음에만 모델 약 6.6GB를 내려받습니다.</p>
      <p>3. 실행 창을 켜 둔 채 ‘PC 연결 확인’을 누르세요. 브라우저가 요청하면 이 사이트의 로컬 네트워크 접근을 허용합니다.</p>
      <p>다음부터는 실행 파일만 열면 됩니다. 연결이 끊기면 분석이 멈춥니다. 사이트에는 작품 정보와 확인용 장면 설명·시간이 비공개로 저장됩니다.</p>
    </details>
  </div>;
}
