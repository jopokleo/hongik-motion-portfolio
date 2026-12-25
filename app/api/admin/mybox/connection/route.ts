import {adminIdentity,boundedBody,checkWriteRequest,HttpError,json} from '@/lib/server';
import {checkConnection,connect,disconnect,status} from '@/lib/mybox-connection';
export const dynamic='force-dynamic';
function problem(e:unknown){
  // Do not log request bodies or upstream exceptions.
  if(e instanceof HttpError)return json({error:e.message},e.status);
  return json({error:'연결 상태를 확인하지 못했습니다. 잠시 후 다시 시도하세요.'},503);
}
export async function GET(){
  try{await adminIdentity();return json(await status());}catch(e){return problem(e);}
}
export async function POST(req:Request){
  try{
    checkWriteRequest(req);await adminIdentity();
    if(!req.headers.get('content-type')?.startsWith('application/json'))throw new HttpError(415,'입력 형식을 확인하세요.');
    const body=await boundedBody(req,8192);
    const data=JSON.parse(new TextDecoder().decode(body));
    if(data.action==='disconnect')return json(await disconnect());
    if(data.action==='check')return json(await checkConnection());
    if(data.action==='connect'&&typeof data.token==='string'&&typeof data.expires==='string')
      return json(await connect(data.token.trim(),data.expires));
    return json({error:'요청 내용을 확인하세요.'},400);
  }catch(e){return problem(e);}
}
