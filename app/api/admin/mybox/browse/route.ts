import {adminIdentity,boundedBody,checkWriteRequest,errorResponse,json} from '@/lib/server';
import {storedToken} from '@/lib/mybox-connection';
import {downloadSource,validResource} from '@/lib/mybox-video';

export const dynamic='force-dynamic';
type Item={resourceId:string;name:string;type:string;category?:string;size:number;isHidden?:boolean};
function failure(code:string){
  return json({error:['401','403'].includes(code)?'MYBOX 연결 설정에서 토큰을 확인하세요.':code==='429'?'요청이 많습니다. 잠시 후 다시 시도하세요.':'MYBOX 폴더를 열 수 없습니다. 연결 상태를 확인하세요.'},502);
}
export async function POST(req:Request){
  let bytes:Uint8Array;
  try{checkWriteRequest(req);await adminIdentity();bytes=await boundedBody(req,16384);}
  catch(e){return errorResponse(e);}
  let folder='',cursor='';
  try{
    const data=JSON.parse(new TextDecoder().decode(bytes));
    folder=data.folder??'';cursor=data.cursor??'';
    if(typeof folder!=='string'||(folder&&!validResource(folder))||typeof cursor!=='string'||cursor.length>8192)throw Error();
  }catch{return json({error:'폴더 주소가 올바르지 않습니다.'},400);}
  try{
    const token=await storedToken();
    if(!token)return json({error:'MYBOX 연결 설정을 먼저 완료하세요.'},409);
    const url=new URL('https://open-api.mybox.naver.com/v1/drive/'+(folder?'folders/'+encodeURIComponent(folder)+'/':'')+'resources');
    url.searchParams.set('count','100');url.searchParams.set('sort','name,asc');
    if(cursor)url.searchParams.set('cursor',cursor);
    const r=await fetch(url,{headers:{Authorization:'Bearer '+token},redirect:'manual',signal:AbortSignal.timeout(15000),cache:'no-store'});
    if(!r.ok)return failure(String(r.status));
    const data=await r.json() as {resources:Item[];responseMetaData?:{nextCursor?:string}};
    const items=data.resources.flatMap(x=>{
      const folder=x.type==='folder';
      if(x.isHidden||!validResource(x.resourceId)||!x.name||(!folder&&(x.type!=='file'||(x.category!=='video'&&!/\.(mp4|m4v|mov|avi|webm|mkv|wmv|mpg|mpeg|mts|m2ts|3gp)$/i.test(x.name)))))return [];
      return [{id:x.resourceId,name:x.name,folder,size:x.size}];
    });
    return json({items,next:data.responseMetaData?.nextCursor||''});
  }catch{return failure('');}
}

// Only same-origin video elements in the authenticated editor may request previews.
export async function GET(req:Request){
  try{await adminIdentity();}catch(e){return errorResponse(e);}
  if(req.headers.get('sec-fetch-site')!=='same-origin'||req.headers.get('sec-fetch-dest')!=='video')return new Response(null,{status:403});
  const id=new URL(req.url).searchParams.get('id');
  const range=req.headers.get('range')||'bytes=0-';
  if(!validResource(id)||!/^bytes=\d{1,16}-\d{0,16}$/.test(range))return new Response(null,{status:400});
  try{
    const token=await storedToken();
    if(token)return await downloadSource(id,token,fetch,range,true);
  }catch{}
  return new Response(null,{status:422});
}
