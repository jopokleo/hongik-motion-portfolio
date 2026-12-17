// Keep full-size uploads unchanged, including transparency and metadata.
export async function uploadThumbnail(file:Blob):Promise<string|undefined>{
  try {
    const bitmap=await createImageBitmap(file);
    const canvas=document.createElement('canvas');
    try{
      canvas.width=Math.min(640,bitmap.width);
      canvas.height=Math.max(1,Math.round(bitmap.height*canvas.width/bitmap.width));
      if(canvas.height>4096)return;
      const ctx=canvas.getContext('2d');
      if(!ctx)return;
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    }finally{bitmap.close();}
    const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done,'image/webp',0.84));
    if(!blob || blob.type!=='image/webp' || blob.size>=file.size)return;
    const response=await fetch('/api/admin/upload',{method:'POST',headers:{
      'Content-Type':'image/webp','X-Portfolio-Editor':'1','X-File-Name':'preview-640.webp'
    },body:blob});
    if(response.ok)return (await response.json() as {src:string}).src;
  }catch{ /* The original remains usable if the browser lacks WebP support. */ }
}
