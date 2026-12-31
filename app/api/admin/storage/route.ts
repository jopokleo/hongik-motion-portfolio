import {z} from 'zod';
import {adminIdentity,boundedBody,checkWriteRequest,errorResponse,json,mediaDb} from '@/lib/server';
import {mediaIdPattern,type MediaFile,type StorageReport} from '@/lib/media-references';

export const dynamic='force-dynamic';
const cutoff=()=>new Date(Date.now()-24*60*60*1000).toISOString();
const revision="COALESCE((SELECT revision FROM portfolio_documents WHERE id='main'),0)";

// Check every saved reference, including private projects. A completed upload
// is usable before its editor tab saves, so recent unattached files are held.
const inventory=`
  WITH works AS (
    SELECT project.value AS work FROM portfolio_documents AS doc,
      json_each(doc.payload,'$.projects') AS project WHERE doc.id='main'
  ), paths(path) AS (
    SELECT json_extract(work,'$.cover') FROM works
    UNION ALL SELECT json_extract(work,'$.thumbnail') FROM works
    UNION ALL SELECT json_extract(photo.value,'$.src') FROM works, json_each(work,'$.images') AS photo
  ), inventory AS (
    SELECT id,name,size,created_at,CASE
      WHEN id IN (SELECT substr(path,8) FROM paths WHERE path GLOB '/media/*') THEN 'used'
      WHEN julianday(created_at)<=julianday(?) THEN 'unused'
      ELSE 'protected' END AS state
    FROM portfolio_media
  )`;

export async function GET(req:Request){
  try{
    await adminIdentity();
    const params=new URL(req.url).searchParams;
    const after=params.get('after')||'';
    if(after&&(after.length>300||!mediaIdPattern.test(after)))return json({error:'목록 위치를 확인해 주세요.'},400);
    const db=mediaDb(),until=cutoff(),limit=200;
    const queries=[
      db.prepare('SELECT '+revision+' AS revision'),
      db.prepare(inventory+' SELECT state,COUNT(*) AS count,SUM(size) AS bytes FROM inventory GROUP BY state').bind(until),
    ];
    if(params.get('files')==='1')queries.push(db.prepare(inventory+
      " SELECT id,name,size,created_at FROM inventory WHERE state='unused' AND id>? ORDER BY id LIMIT ?").bind(until,after,limit+1));
    const [version,stats,page]=await db.batch<Record<string,unknown>>(queries);
    const files=(page?.results??[]) as MediaFile[];
    const report:StorageReport={
      revision:Number(version.results[0].revision),total:{count:0,bytes:0},
      used:{count:0,bytes:0},protected:{count:0,bytes:0},unused:{count:0,bytes:0},
      files:files.slice(0,limit),next:files.length>limit?files[limit-1].id:'',
    };
    for(const row of stats.results){
      const state=row.state as 'used'|'protected'|'unused';
      const count=Number(row.count),bytes=Number(row.bytes);
      report[state]={count,bytes};
      report.total.count+=count;report.total.bytes+=bytes;
    }
    return json(report);
  }catch(e){return errorResponse(e);}
}

const selection=z.object({
  revision:z.number().int().nonnegative(),
  ids:z.array(z.string().max(300).regex(mediaIdPattern)).min(1).max(100),
}).strict();

export async function POST(req:Request){
  try{
    checkWriteRequest(req);await adminIdentity();
    if(!req.headers.get('content-type')?.includes('application/json'))return json({error:'JSON 형식이 필요합니다.'},415);
    const bytes=await boundedBody(req,40*1024);
    let data:unknown;
    try{data=JSON.parse(new TextDecoder().decode(bytes));}catch{return json({error:'입력 형식이 올바르지 않습니다.'},400);}
    const parsed=selection.safeParse(data);
    if(!parsed.success||new Set(parsed.data.ids).size!==parsed.data.ids.length)
      return json({error:'정리할 이미지 목록을 확인해 주세요.'},400);
    const {ids,revision:expected}=parsed.data;
    const db=mediaDb();
    // The reviewed set must still be eligible in full. Delete both tables in
    // one transaction. Neither the gallery document nor MYBOX is modified.
    const allowed=inventory+`, picked AS (
      SELECT id FROM inventory WHERE state='unused' AND id IN (SELECT value FROM json_each(?))
      AND ${revision}=?
    ) SELECT id FROM picked WHERE (SELECT count(*) FROM picked)=?`;
    const args=[cutoff(),JSON.stringify(ids),expected,ids.length];
    const [,removed]=await db.batch<{size:number}>([
      db.prepare('DELETE FROM portfolio_image_chunks WHERE media_id IN ('+allowed+')').bind(...args),
      db.prepare('DELETE FROM portfolio_media WHERE id IN ('+allowed+') RETURNING size').bind(...args),
    ]);
    if(removed.results.length!==ids.length)return json({error:'작품이나 파일 상태가 바뀌었습니다. 목록을 다시 확인해 주세요.'},409);
    return json({count:removed.results.length,bytes:removed.results.reduce((n,row)=>n+row.size,0)});
  }catch(e){return errorResponse(e);}
}
