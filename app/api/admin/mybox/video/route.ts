import {storedToken} from '@/lib/mybox-connection';
import {adminIdentity,boundedBody,checkWriteRequest,errorResponse,json} from '@/lib/server';
import {unlockCatalog} from '@/lib/mybox-server';
import {myboxVideo} from '@/lib/domain';
import {sourceId,downloadSource,validResource} from '@/lib/mybox-video';
export const dynamic='force-dynamic';
export async function POST(req:Request){
  let body:Uint8Array;
  try{
    checkWriteRequest(req);await adminIdentity();
    body=await boundedBody(req,48*1024);
  }catch(e){return errorResponse(e);}
  let viewer:string,token:string,resource='';
  try{
    const data=JSON.parse(new TextDecoder().decode(body));
    viewer=data.viewer;

    if(validResource(data.resource))resource=data.resource;
    else if(typeof viewer!=='string'||!myboxVideo(viewer))throw Error();
  }catch{return json({error:'MYBOX 공유 영상 주소를 확인하세요.'},400);}
  try{token=await storedToken();}catch{return json({error:'MYBOX 연결 설정에서 토큰을 다시 등록하세요.'},409);}
  if(!token||token.length>4096||/\s/.test(token))return json({error:'MYBOX 연결 설정을 완료하거나 원본 MP4를 선택하세요.'},400);
  let id:string|null=null;
  if(resource)id=resource;
  else try{
    const catalog=await unlockCatalog(new URL(viewer).searchParams.get('shareKey')!);
    id=sourceId(viewer,catalog);
  }catch{ /* Do not expose the supplied address or token. */ }
  if(!id)return json({error:'연결된 공유 목록에 없는 영상입니다. 원본 MP4를 선택해 주세요.'},400);
  try{return await downloadSource(id,token);}
  catch(e){
    const code=e instanceof Error?e.message:'';
    const message=['401','403'].includes(code)?'MYBOX 토큰의 유효기간과 접근 권한을 확인하세요.':
      code==='429'?'MYBOX 요청 한도에 도달했습니다. 잠시 후 다시 시도하세요.':
      'MYBOX에서 원본을 가져오지 못했습니다. 원본 MP4를 선택해 다시 시도하세요.';
    return json({error:message},502);
  }
}
