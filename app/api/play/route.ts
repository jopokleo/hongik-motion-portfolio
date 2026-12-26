import {db,json} from '@/lib/server';
import {myboxVideo,safeId} from '@/lib/domain';
import {storedToken} from '@/lib/mybox-connection';
import {unlockCatalog} from '@/lib/mybox-server';
import {downloadSource,sourceId,validResource} from '@/lib/mybox-video';

export const dynamic='force-dynamic';

export async function GET(req:Request){
  const missing=()=>json({error:'영상을 찾을 수 없습니다.'},404);
  const site=req.headers.get('sec-fetch-site');
  if(site&&site!=='same-origin'&&site!=='none')return missing();
  const work=new URL(req.url).searchParams.get('work');
  if(!work||!safeId.safeParse(work).success)return missing();
  const range=req.headers.get('range')||undefined;
  if(range&&!/^bytes=(?:\d{1,16}-\d{0,16}|-\d{1,16})$/.test(range))return new Response(null,{status:416});
  try{
    // Only a published project's persisted binding can select a MYBOX file.
    const row=await db().prepare(`SELECT json_extract(p.value,'$.myboxResource') AS resource,
      json_extract(p.value,'$.youtubeUrl') AS viewer
      FROM portfolio_documents AS d,json_each(d.payload,'$.projects') AS p
      WHERE d.id='main' AND json_extract(p.value,'$.id')=?
      AND json_extract(p.value,'$.published')=1 LIMIT 1`).bind(work).first<{resource:string|null;viewer:string|null}>();
    if(!row||row.viewer&&!myboxVideo(row.viewer))return missing();
    let id=row.resource;
    if(!id&&row.viewer){
      const catalog=await unlockCatalog(new URL(row.viewer).searchParams.get('shareKey')!);
      id=sourceId(row.viewer,catalog);
    }
    if(!validResource(id))return missing();
    const token=await storedToken();
    if(token)return await downloadSource(id,token,fetch,range,true);
  }catch{}
  return json({error:'지금 영상을 재생할 수 없습니다.'},503);
}
