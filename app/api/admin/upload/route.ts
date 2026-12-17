import {receiveBlock} from '@/lib/segmented-upload';
import {storeMedia} from '@/lib/media-storage';
import {sniffImage} from '@/lib/domain';
import {adminIdentity,checkWriteRequest,boundedBody,mediaDb,json,errorResponse,HttpError} from '@/lib/server';
export const dynamic='force-dynamic';
export async function POST(request:Request){try{
  checkWriteRequest(request);const user=await adminIdentity();
  let name='image';try{name=decodeURIComponent(request.headers.get('x-file-name')||'image').slice(0,180);}catch{}
  if(request.headers.has('x-upload-key'))return await receiveBlock(request,mediaDb(),user.id,name);
  const bytes=await boundedBody(request,8*1024*1024);const image=sniffImage(bytes);
  if(!image)throw new HttpError(415,'JPG, PNG, WebP 이미지만 업로드할 수 있습니다.');
  const id=`${crypto.randomUUID()}.${image.ext}`;
  await storeMedia(mediaDb(),id,bytes,user.id,name,image.mime);
  return json({src:`/media/${id}`,name,size:bytes.length},201);
}catch(e){return errorResponse(e);}}
