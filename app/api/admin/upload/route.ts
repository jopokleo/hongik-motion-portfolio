import {sniffImage} from '@/lib/domain';
import {adminIdentity,checkWriteRequest,boundedBody,bucket,db,json,errorResponse,HttpError} from '@/lib/server';
export const dynamic='force-dynamic';
export async function POST(request:Request){try{
  checkWriteRequest(request);const user=await adminIdentity();
  const bytes=await boundedBody(request,8*1024*1024);const image=sniffImage(bytes);
  if(!image)throw new HttpError(415,'JPG, PNG, WebP 이미지만 업로드할 수 있습니다.');
  const id=`${crypto.randomUUID()}.${image.ext}`;
  let name='image';try{name=decodeURIComponent(request.headers.get('x-file-name')||'image').slice(0,180);}catch{}
  await bucket().put(id,bytes,{httpMetadata:{contentType:image.mime}});
  try{await db().prepare('INSERT INTO portfolio_media (id,owner_id,name,mime,size,created_at) VALUES (?,?,?,?,?,?)').bind(id,user.id,name,image.mime,bytes.length,new Date().toISOString()).run();}catch(e){await bucket().delete(id);throw e;}
  return json({src:`/media/${id}`,name,size:bytes.length},201);
}catch(e){return errorResponse(e);}}
