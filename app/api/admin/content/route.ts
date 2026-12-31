import {z} from 'zod';
import {portfolioSchema} from '@/lib/domain';
import {readPortfolio,savePortfolio,MissingMediaError} from '@/lib/repository';
import {adminIdentity,checkWriteRequest,boundedBody,db,json,errorResponse,HttpError} from '@/lib/server';
export const dynamic='force-dynamic';
export async function GET(){try{await adminIdentity();return json(await readPortfolio(db()));}catch(e){return errorResponse(e);}}
export async function PUT(request:Request){try{
  checkWriteRequest(request);await adminIdentity();
  if(!request.headers.get('content-type')?.includes('application/json'))throw new HttpError(415,'JSON 형식이 필요합니다.');
  const body=await boundedBody(request,2*1024*1024);let raw;try{raw=JSON.parse(new TextDecoder().decode(body));}catch{throw new HttpError(400,'입력 형식을 확인해 주세요.');}
  const parsed=z.object({data:portfolioSchema,revision:z.number().int().nonnegative()}).safeParse(raw);
  if(!parsed.success)return json({error:parsed.error.issues[0]?.message||'입력 내용을 확인해 주세요.'},400);
  const result=await savePortfolio(db(),parsed.data.data,parsed.data.revision);
  if(!result)return json({error:'다른 창에서 수정된 내용이 있습니다. 현재 입력을 복사해 두고 최신 내용을 다시 불러와 주세요.'},409);
  return json(result);
}catch(e){if(e instanceof MissingMediaError)return json({error:e.message},422);return errorResponse(e);}}
