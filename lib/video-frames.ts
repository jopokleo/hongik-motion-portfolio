export type Frame={blob:Blob;url:string;time:number|null;name?:string;score?:number};
const waitEvent=(v:HTMLVideoElement,name:string)=>new Promise<void>((resolve,reject)=>{const done=()=>{clearTimeout(timer);v.removeEventListener(name,ok);v.removeEventListener('error',fail);};const ok=()=>{done();resolve();};const fail=()=>{done();reject(new Error('영상을 읽을 수 없습니다. H.264 MP4로 변환해 주세요.'));};const timer=setTimeout(fail,15000);v.addEventListener(name,ok,{once:true});v.addEventListener('error',fail,{once:true});});
export async function seek(v:HTMLVideoElement,time:number){if(Math.abs(v.currentTime-time)<.001&&v.readyState>=2)return;const ready=waitEvent(v,'seeked');v.currentTime=time;await ready;}
export async function capture(v:HTMLVideoElement):Promise<Frame>{
 const c=document.createElement('canvas');
 if(!v.videoWidth||!v.videoHeight)throw new Error('영상이 준비될 때까지 기다려 주세요.');
 const scale=Math.min(1,1920/v.videoWidth,1080/v.videoHeight);
 c.width=Math.max(1,Math.round(v.videoWidth*scale));
 c.height=Math.max(1,Math.round(v.videoHeight*scale));
 const ctx=c.getContext('2d')!;
 ctx.imageSmoothingQuality='high';
 ctx.drawImage(v,0,0,c.width,c.height);
 const encode=(type:string)=>new Promise<Blob|null>(done=>c.toBlob(done,type,.92));
 let blob=await encode('image/webp');
 if(blob?.type!=='image/webp')blob=await encode('image/jpeg');
 if(!blob)throw Error('장면을 이미지로 변환하지 못했습니다.');
 return {blob,url:URL.createObjectURL(blob),time:v.currentTime};
}
export async function extractFrames(file:File,progress:(n:number)=>void,signal:AbortSignal){
 const v=document.createElement('video');v.muted=true;v.preload='auto';const url=URL.createObjectURL(file);const frames:Frame[]=[];
 try{const ready=waitEvent(v,'loadeddata');v.src=url;await ready;if(!Number.isFinite(v.duration)||v.duration<.2)throw new Error('영상 길이를 확인할 수 없습니다.');
 const c=document.createElement('canvas');c.width=24;c.height=14;const ctx=c.getContext('2d',{willReadFrequently:true})!;
 const candidates:{time:number;pixels:Uint8ClampedArray;contrast:number}[]=[];const count=Math.min(72,Math.max(18,Math.ceil(v.duration/2)));
 for(let i=0;i<count;i++){signal.throwIfAborted();const time=v.duration*(.025+.95*i/(count-1));await seek(v,time);ctx.drawImage(v,0,0,24,14);const pixels=ctx.getImageData(0,0,24,14).data;let sum=0,square=0;for(let k=0;k<pixels.length;k+=4){const x=(pixels[k]+pixels[k+1]+pixels[k+2])/3;sum+=x;square+=x*x;}const mean=sum/336;candidates.push({time,pixels,contrast:Math.sqrt(Math.max(0,square/336-mean*mean))});progress(Math.round((i+1)/count*75));}
 const distance=(a:Uint8ClampedArray,b:Uint8ClampedArray)=>{let sum=0;for(let i=0;i<a.length;i++)if(i%4!==3)sum+=Math.abs(a[i]-b[i]);return sum/(336*3);};
 const selected:typeof candidates=[];
 for(let segment=0;segment<6;segment++){const subset=candidates.filter((_,i)=>Math.min(5,Math.floor(i/count*6))===segment);const ranked=subset.map(x=>({x,score:x.contrast*.18+(selected.length?Math.min(...selected.map(p=>distance(x.pixels,p.pixels))):0)})).sort((a,b)=>b.score-a.score);if(ranked[0])selected.push(ranked[0].x);}
 for(let i=0;i<selected.length;i++){signal.throwIfAborted();await seek(v,selected[i].time);frames.push({...await capture(v),score:selected[i].contrast});progress(75+Math.round((i+1)/selected.length*25));}return frames;
 }catch(e){frames.forEach(f=>URL.revokeObjectURL(f.url));throw e;}finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(url);}
}
export const timeLabel=(t:number)=>`${Math.floor(t/60).toString().padStart(2,'0')}:${Math.floor(t%60).toString().padStart(2,'0')}`;
