import {difference,frameQuality,highlightCount,type Still} from '@/lib/highlight-selection';
import {encodeStill} from './highlights';

// The analysis sheet stays on this PC. Only selected portfolio photos are uploaded.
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

export async function sampleVideo(id:string,signal:AbortSignal,progress:(count:number)=>void,photos=false){
  const video=document.createElement('video');
  video.muted=true;video.playsInline=true;video.preload='metadata';
  try{
    const ready=waitFor(video,'loadedmetadata',signal);
    video.src=previewUrl(id);
    await ready;
    const {duration,videoWidth:w,videoHeight:h}=video;
    if(!w||!h||!Number.isFinite(duration)||duration<.4)throw Error('영상 길이나 해상도를 확인할 수 없습니다.');
    const sheet=document.createElement('canvas'),probe=document.createElement('canvas');
    const frame=document.createElement('canvas'),stills:Still[]=[];
    probe.width=w>=h?48:28;probe.height=w>=h?28:48;
    const scale=Math.min(448/Math.max(w,h),336/Math.min(w,h),1);
    const width=Math.round(w*scale),height=Math.round(h*scale);
    if(Math.min(width,height)<24)throw Error('영상 해상도가 너무 작습니다.');
    const columns=w>=h?2:3;
    sheet.width=columns*width;sheet.height=highlightCount/columns*height;
    const ctx=sheet.getContext('2d'),small=probe.getContext('2d',{willReadFrequently:true});
    if(!ctx||!small)throw Error('이 브라우저에서는 장면 추출을 지원하지 않습니다.');
    ctx.imageSmoothingQuality='high';
    const times:number[]=[];
    let useful=0,photoError='';
    // Probe adjacent positions at low resolution only if a shot is blank or
    // nearly identical. Encode at most one portfolio photo per time segment.
    const grids:Uint8ClampedArray[]=[];
    for(let i=0;i<highlightCount;i++){
      let found=false;
      for(const offset of [.5,.77,.23]){
        signal.throwIfAborted();
        const seeked=waitFor(video,'seeked',signal);
        video.currentTime=duration*(i+offset)/highlightCount;
        await seeked;
        if(video.readyState<2)await waitFor(video,'loadeddata',signal);
        small.drawImage(video,0,0,probe.width,probe.height);
        const pixels=small.getImageData(0,0,probe.width,probe.height).data;
        const quality=frameQuality(pixels,probe.width);
        if(!quality)continue;
        found=true;
        if(grids.some(grid=>difference(pixels,grid)<1.2))continue;
        grids.push(pixels);
        if(photos&&!photoError){
          try{
            const blob=await encodeStill(video,frame);
            stills.push({time:Math.round(video.currentTime*1000)/1000,pixels,quality,blob});
          }catch(e){photoError=(e as Error).message;}
        }
        break;
      }
      if(found)useful++;
      ctx.drawImage(video,i%columns*width,Math.floor(i/columns)*height,width,height);
      times.push(Math.round(video.currentTime*1000)/1000);
      progress(i+1);
    }
    frame.width=frame.height=1;
    if(useful<2)throw Error('화면이 대부분 비어 있어 소개를 작성하지 않았습니다.');
    signal.throwIfAborted();
    for(const quality of [.82,.68,.5,.34]){
      const image=sheet.toDataURL('image/jpeg',quality);
      if(image.startsWith('data:image/jpeg;base64,')&&image.length<480000)return {image,times,stills,photoError};
    }
    throw Error('분석용 장면을 압축할 수 없습니다.');
  }finally{
    video.pause();video.removeAttribute('src');video.load();
  }
}
