const blockSize=256*1024;
const transfers=new WeakMap<Blob,{key:string;offset:number;src?:string}>();
export async function responseData<T>(response:Response):Promise<T>{
  const raw=await response.text();
  let result;
  try{result=JSON.parse(raw);}catch{}
  if(!response.ok||!result){
    if(response.status===401)throw Error('로그인이 만료됐습니다. 새 탭에서 다시 로그인한 뒤 재시도해 주세요.');
    if(response.status===413)throw Error('파일이 너무 큽니다. 8MB 이하로 줄여 주세요.');
    if(/\b1102\b/.test(raw))throw Error('Cloudflare 처리 한도 초과 (1102). 잠시 후 재시도해 주세요.');
    throw Error(result?.error||'서버 응답 오류 (HTTP '+response.status+')');
  }
  return result as T;
}

export async function sendPhoto(file:Blob,name:string,report:(message:string)=>void,signal?:AbortSignal){
  if(file.size>8388608)throw Error('사진 한 장당 최대 8MB입니다. WebP 최적화를 사용해 주세요.');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('JPG, PNG, WebP만 지원합니다.');
  const job=transfers.get(file)??{key:crypto.randomUUID(),offset:0};
  transfers.set(file,job);
  if(job.src)return job.src;
  while(job.offset<file.size){
    const start=job.offset, end=Math.min(start+blockSize,file.size);
    const body=file.slice(start,end);
    for(let attempt=0;;attempt++){
      signal?.throwIfAborted();
      report(Math.round(start/file.size*100)+'%'+(attempt?' · 재시도 '+attempt+'/2':''));
      let transient=true;
      try{
        const res=await fetch('/api/admin/upload',{method:'POST',headers:{
          'Content-Type':file.type,'X-Portfolio-Editor':'1','X-File-Name':encodeURIComponent(name),
          'X-Upload-Key':job.key,'X-Upload-Offset':String(start),'X-Upload-Size':String(file.size)
        },body,signal:signal?AbortSignal.any([signal,AbortSignal.timeout(45000)]):AbortSignal.timeout(45000)});
        transient=res.status>=500||res.status===429||res.status===408;
        const data=await responseData<{src?:string;next?:number}>(res);
        if(data.src){job.src=data.src;report('100%');return data.src;}
        if(data.next!==end||end===file.size)throw Error('사진 저장 결과를 확인하지 못했습니다.');
        job.offset=end;
        break;
      }catch(e){
        signal?.throwIfAborted();
        if(!transient||attempt>=2)throw e;
        await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));
      }
    }
  }
  throw Error('빈 파일은 업로드할 수 없습니다.');
}

export async function preparePhoto(file:File,optimize:boolean){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('JPG, PNG, WebP만 선택해 주세요.');
  if(!optimize)return file;
  if(file.size>32*1024*1024)throw Error('최적화할 사진은 32MB 이하로 선택해 주세요.');
  const bitmap=await createImageBitmap(file);
  try{
    const scale=Math.min(1,1920/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d')!;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done,'image/webp',.92));
    if(!blob||blob.type!=='image/webp')return file;
    if(scale===1&&blob.size>=file.size)return file;
    return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.webp',{type:blob.type});
  }finally{bitmap.close();}
}
