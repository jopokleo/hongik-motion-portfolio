// Keep decoding in the signed-in browser. The server receives a single small JPEG.
export const previewUrl=(id:string)=>'/api/admin/mybox/browse?id='+encodeURIComponent(id);

function waitFor(video:HTMLVideoElement,event:'loadedmetadata'|'seeked'|'loadeddata',signal:AbortSignal){
  signal.throwIfAborted();
  return new Promise<void>((resolve,reject)=>{
    const clear=()=>{
      clearTimeout(timer);
      video.removeEventListener(event,ok);
      video.removeEventListener('error',fail);
      signal.removeEventListener('abort',cancel);
    };
    function ok(){clear();resolve();}
    function fail(){clear();reject(Error('장면을 읽을 수 없습니다. MYBOX 연결과 브라우저의 영상 재생 지원을 확인해 주세요.'));}
    function cancel(){clear();reject(signal.reason);}
    const timer=setTimeout(fail,20000);
    video.addEventListener(event,ok);
    video.addEventListener('error',fail);
    signal.addEventListener('abort',cancel,{once:true});
  });
}

// Skip fades to solid black or white when an adjacent shot is available.
function visible(ctx:CanvasRenderingContext2D){
  const pixels=ctx.getImageData(0,0,24,14).data;
  let min=255,max=0;
  for(let i=0;i<pixels.length;i+=4){
    const value=(pixels[i]+pixels[i+1]+pixels[i+2])/3;
    min=Math.min(min,value);max=Math.max(max,value);
  }
  return max-min>16;
}

export async function sampleVideo(id:string,signal:AbortSignal,progress:(count:number)=>void){
  const video=document.createElement('video');
  video.muted=true;video.playsInline=true;video.preload='metadata';
  try{
    const ready=waitFor(video,'loadedmetadata',signal);
    video.src=previewUrl(id);
    await ready;
    const {duration,videoWidth:w,videoHeight:h}=video;
    if(!w||!h||!Number.isFinite(duration)||duration<.4)throw Error('영상 길이나 해상도를 확인할 수 없습니다.');
    const sheet=document.createElement('canvas'),probe=document.createElement('canvas');
    probe.width=24;probe.height=14;
    const scale=Math.min(448/Math.max(w,h),336/Math.min(w,h),1);
    const width=Math.round(w*scale),height=Math.round(h*scale);
    if(Math.min(width,height)<24)throw Error('영상 해상도가 너무 작습니다.');
    sheet.width=3*width;sheet.height=3*height;
    const ctx=sheet.getContext('2d'),small=probe.getContext('2d',{willReadFrequently:true});
    if(!ctx||!small)throw Error('이 브라우저에서는 장면 추출을 지원하지 않습니다.');
    ctx.imageSmoothingQuality='high';
    const times:number[]=[];
    let useful=0;
    for(let i=0;i<9;i++){
      for(const offset of [.5,.73]){
        signal.throwIfAborted();
        const seeked=waitFor(video,'seeked',signal);
        video.currentTime=duration*(i+offset)/9;
        await seeked;
        if(video.readyState<2)await waitFor(video,'loadeddata',signal);
        small.drawImage(video,0,0,24,14);
        if(visible(small)){useful++;break;}
      }
      ctx.drawImage(video,i%3*width,Math.floor(i/3)*height,width,height);
      times.push(Math.round(video.currentTime*1000)/1000);
      progress(i+1);
    }
    if(useful<2)throw Error('화면이 대부분 비어 있어 소개를 작성하지 않았습니다.');
    signal.throwIfAborted();
    for(const quality of [.82,.68,.5,.34]){
      const image=sheet.toDataURL('image/jpeg',quality);
      if(image.startsWith('data:image/jpeg;base64,')&&image.length<480000)return {image,times};
    }
    throw Error('분석용 장면을 압축할 수 없습니다.');
  }finally{
    video.pause();video.removeAttribute('src');video.load();
  }
}
