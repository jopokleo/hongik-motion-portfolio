'use client';
import {useRef,useState} from 'react';
import {timeLabel} from '@/lib/video-frames';
import type {Project} from '@/lib/domain';
import {previewUrl} from './mybox-sample';

type Analysis=NonNullable<Project['autoImport']>['analysis'];

export default function AnalysisReview({source,analysis}:{source:string;analysis:Analysis}){
  const [open,setOpen]=useState(false);
  const player=useRef<HTMLVideoElement>(null);
  function jump(time:number){
    const video=player.current;
    if(!video)return;
    video.pause();video.currentTime=time;
  }
  return <details className="analysis-review" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{analysis?'AI가 참고한 장면 확인 · '+analysis.genre:'MYBOX 원본 재생'}</summary>
    {open&&<>
      <video ref={player} src={previewUrl(source)} playsInline controls preload="metadata" aria-label="MYBOX 원본 영상"/>
      {analysis&&<>
        <p>시간을 누르면 해당 장면으로 이동합니다.</p>
        {analysis.shots.map((s,i)=><button type="button" key={i} onClick={()=>jump(s.time)}>
          <span>{timeLabel(s.time)}.{Math.floor(s.time%1*10)}</span>{s.detail}
        </button>)}
        <p>소개 구성 참고 · {analysis.references.filter(Boolean).join(' / ')||analysis.genre+' 작성 가이드'}</p>
        {!!analysis.note&&<p className="text-amber-200">확인 필요 · {analysis.note}</p>}
        <p>확인용 메모와 원본 파일명은 관리자에게만 보입니다.</p>
      </>}
    </>}
  </details>;
}
