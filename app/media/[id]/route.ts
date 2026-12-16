import {readMedia} from '@/lib/media-storage';
import {isPublicMedia} from '@/lib/repository';
import {adminIdentity,mediaDb,db,errorResponse,HttpError} from '@/lib/server';
export const dynamic='force-dynamic';
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){try{
  const {id}=await params;if(!/^[a-z0-9-]+\\.(png|jpg|webp)$/.test(id))throw new HttpError(404,'이미지를 찾을 수 없습니다.');
  const database=db();
  if(!await isPublicMedia(database,`/media/${id}`)){try{await adminIdentity();}catch{throw new HttpError(404,'이미지를 찾을 수 없습니다.');}}
  const row=await database.prepare('SELECT mime,size FROM portfolio_media WHERE id = ?').bind(id).first<{mime:string;size:number}>();
  if(!row)throw new HttpError(404,'이미지를 찾을 수 없습니다.');
  const bytes=await readMedia(mediaDb(),id,row.size);
  return new Response(bytes,{headers:{'Content-Type':row.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}catch(e){return errorResponse(e);}}
