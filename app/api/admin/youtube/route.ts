import {youtubeId} from '@/lib/domain';
import {adminIdentity,json,errorResponse,HttpError} from '@/lib/server';
export async function GET(request:Request){try{
 await adminIdentity();const id=youtubeId(new URL(request.url).searchParams.get('url')||'');
 if(!id)throw new HttpError(400,'유튜브 주소를 확인해 주세요.');
 const res=await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`,{signal:AbortSignal.timeout(8000)});
 if(!res.ok)throw new HttpError(422,'영상 정보를 가져올 수 없습니다. 제목을 직접 입력해 계속할 수 있습니다.');
 const value=await res.json() as {title?:string;author_name?:string};return json({title:(value.title||'').slice(0,120),author:value.author_name||''});
}catch(e){return errorResponse(e);}}
