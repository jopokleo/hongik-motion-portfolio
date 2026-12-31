import {chooseHighlights,highlightCount,type Still} from '@/lib/highlight-selection';
import type {Project} from '@/lib/domain';
import {timeLabel} from '@/lib/video-frames';
import {sendPhoto} from './upload-client';
import {uploadThumbnail} from './thumbnail';

export async function encodeStill(video:HTMLVideoElement,canvas:HTMLCanvasElement){
  const scale=Math.min(1,1920/Math.max(video.videoWidth,video.videoHeight));
  canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
  canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('작업 사진을 만들 수 없습니다.');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(video,0,0,canvas.width,canvas.height);
  for(const quality of [.88,.78,.68]){
    const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done,'image/webp',quality));
    if(blob?.type==='image/webp'&&(blob.size<=360*1024||quality===.68))return blob;
    if(blob?.type!=='image/webp')break;
  }
  const jpeg=await new Promise<Blob|null>(done=>canvas.toBlob(done,'image/jpeg',.86));
  if(!jpeg)throw Error('사진을 압축할 수 없습니다.');
  return jpeg;
}

const caption=(time:number)=>timeLabel(time)+'.'+String(Math.floor((time%1)*100)).padStart(2,'0');

export async function addHighlights(work:Project,stills:Still[],signal:AbortSignal,report:(stage:string)=>void){
  const images=[...work.images];
  const available=stills.filter(s=>!images.some(p=>p.caption===caption(s.time)));
  const keyTimes=work.autoImport?.analysis?.shots.map(s=>s.time)??[];
  const {frames,cover}=chooseHighlights(available,keyTimes,highlightCount-images.length);
  let main:Project['images'][number]|undefined;
  for(const frame of frames){
    signal.throwIfAborted();
    const index=images.length+1;
    const name='highlight-'+index+(frame.blob.type==='image/webp'?'.webp':'.jpg');
    const src=await sendPhoto(frame.blob,name,v=>report('하이라이트 사진 '+index+' / 6 · '+v),signal);
    const photo={src,alt:(work.title||'작품')+' — 장면 '+index,caption:caption(frame.time)};
    images.push(photo);
    if(frame===cover)main=photo;
  }
  signal.throwIfAborted();
  if(!main||work.cover)return {...work,images};
  report('대표 이미지 준비 중');
  const thumbnail=await uploadThumbnail(cover.blob,signal);
  signal.throwIfAborted();
  return {...work,images,cover:main.src,coverAlt:main.alt,thumbnail};
}
