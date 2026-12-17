import {Buffer} from 'node:buffer';
import {readMedia} from '@/lib/media-storage';
import {isPublicMedia} from '@/lib/repository';
import {adminIdentity,mediaDb,db,errorResponse,HttpError} from '@/lib/server';
declare const __LEGACY_COVERS__: Record<string,string>;
const previews = __LEGACY_COVERS__;
export const dynamic='force-dynamic';

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
  try {
    const {id}=await params;
    const missing=()=>new HttpError(404,'이미지를 찾을 수 없습니다.');
    if(!/^[a-z0-9-]+\.(png|jpg|webp)$/.test(id))throw missing();
    const database=db();
    const src='/media/'+id;
    const url=new URL(request.url);
    // The admin download endpoint must always return the exact original.
    const visible=url.pathname.startsWith('/media/') && await isPublicMedia(database,src);
    if(!visible){try{await adminIdentity();}catch{throw missing();}}
    const preview=visible && url.searchParams.get('thumb')==='640' && previews[src];
    const headers=new Headers({
      'Cache-Control':visible?'private, no-cache, must-revalidate':'private, no-store',
      'X-Content-Type-Options':'nosniff'
    });
    // Upload IDs are immutable. Check publication before any 304 or cache hit.
    if(visible){
      const etag='"'+id+(preview?'-640-v1':'')+'"';
      headers.set('ETag',etag);
      if(request.headers.get('if-none-match')?.split(',').some(v=>v.trim()===etag))
        return new Response(null,{status:304,headers});
    }
    if(preview){
      headers.set('Content-Type','image/webp');
      return new Response(new Uint8Array(Buffer.from(preview,'base64')),{headers});
    }
    // Store only image bytes under a private cache namespace, never an
    // authorized HTTP response. Cache failure falls back to D1.
    const cache=visible ? await caches.open('portfolio-media-v1').catch(()=>null) : null;
    const key=new URL(src,url.origin).href;
    const hit=await cache?.match(key).catch(()=>null);
    if(hit){
      headers.set('Content-Type',hit.headers.get('Content-Type')!);
      return new Response(hit.body,{headers});
    }
    const row=await database.prepare('SELECT mime,size FROM portfolio_media WHERE id = ?').bind(id).first<{mime:string;size:number}>();
    if(!row)throw missing();
    const bytes=await readMedia(mediaDb(),id,row.size);
    headers.set('Content-Type',row.mime);
    if(cache)await cache.put(key,new Response(bytes,{headers:{
      'Content-Type':row.mime,'Cache-Control':'public, max-age=86400'
    }})).catch(()=>{});
    return new Response(bytes,{headers});
  }catch(e){return errorResponse(e);}
}
