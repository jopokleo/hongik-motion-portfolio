import { env } from 'cloudflare:workers';
import { headers } from 'next/headers';
import { currentAdmin } from './github-login';
import { type Database } from './repository';
import { validWriteOrigin } from './auth-policy';

export class HttpError extends Error { constructor(public status:number,message:string){super(message);} }
export function db(){const binding=(env as unknown as {DB?:Database}).DB;if(!binding)throw new HttpError(503,'저장소를 준비 중입니다. 잠시 후 다시 시도해 주세요.');return binding;}
export function mediaDb(){return (env as unknown as {DB:D1Database}).DB;}
export async function adminIdentity(){
  const user=await currentAdmin(await headers());
  if (!user) throw new HttpError(401,'GitHub 관리자 로그인이 필요합니다.');
  return user;
}
export function checkWriteRequest(request:Request){
  if(!validWriteOrigin(request.url,request.headers.get('origin'),request.headers.get('x-portfolio-editor')))throw new HttpError(403,'사이트의 관리자 화면에서 다시 시도해 주세요.');
}
export async function boundedBody(request:Request,limit:number){
  if(Number(request.headers.get('content-length')||0)>limit)throw new HttpError(413,'파일 또는 입력 내용이 너무 큽니다.');
  const reader=request.body?.getReader();if(!reader)throw new HttpError(400,'입력 내용이 없습니다.');
  const chunks:Uint8Array[]=[];let length=0;
  for(;;){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>limit){await reader.cancel();throw new HttpError(413,'파일 또는 입력 내용이 너무 큽니다.');}chunks.push(value);}
  const body=new Uint8Array(length);let offset=0;for(const c of chunks){body.set(c,offset);offset+=c.length;}return body;
}
export function json(value:unknown,status=200){return Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
export function errorResponse(error:unknown){
  if(error instanceof HttpError)return json({error:error.message},error.status);
  console.error('Portfolio operation failed',error instanceof Error?error.message:error);
  return json({error:'저장소 연결에 문제가 있습니다. 입력 내용은 유지되니 잠시 후 다시 시도해 주세요.'},503);
}
