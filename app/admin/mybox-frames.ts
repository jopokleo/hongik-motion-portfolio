export async function readOriginal(viewer:string,signal:AbortSignal,report:(v:string)=>void,resource=''){
  report('MYBOX 원본 연결 중');
  const res=await fetch('/api/admin/mybox/video',{method:'POST',signal,cache:'no-store',
    headers:{'X-Portfolio-Editor':'1','Content-Type':'application/json'},body:JSON.stringify({viewer,resource})});
  if(!res.ok){
    const issue=await res.json().catch(()=>null) as {error?:string}|null;
    throw Error(issue?.error||'원본을 가져오지 못했습니다. 로그인 상태를 확인하세요.');
  }
  report('MYBOX 영상 내려받는 중');
  const blob=await res.blob();
  if(!blob.size)throw Error('빈 영상입니다.');
  return new File([blob],'mybox.mp4',{type:'video/mp4'});
}
