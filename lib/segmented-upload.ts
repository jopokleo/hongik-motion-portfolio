import {sniffImage} from './domain';
import {chunkBytes} from './media-storage';
import {boundedBody,HttpError,json} from './server';

const block=256*1024;
const conflict=()=>new HttpError(409,'조각이 일치하지 않습니다. 파일을 다시 선택해 주세요.');

// One user-authenticated request per block. Completed media are immutable:
// never overwrite parts, even when a response was lost and a POST is retried.
export async function receiveBlock(req:Request,db:D1Database,owner:string,name:string){
  const key=req.headers.get('x-upload-key')!;
  const size=Number(req.headers.get('x-upload-size'));
  const offset=Number(req.headers.get('x-upload-offset'));
  const ext=({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'} as Record<string,string>)[req.headers.get('content-type')||''];
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(key)||!['jpg','png','webp'].includes(ext)
    ||!Number.isInteger(size)||size<12||size>8388608||!Number.isInteger(offset)||offset<0||offset>=size||offset%block)throw new HttpError(400,'업로드 범위를 확인해 주세요.');
  const id='upload-'+key+'.'+ext;
  const bytes=await boundedBody(req,block);
  if(bytes.length!==Math.min(block,size-offset))throw conflict();
  if(!offset && sniffImage(bytes)?.ext!==ext)throw new HttpError(415,'이미지 형식이 파일 내용과 다릅니다.');
  const existing=await db.prepare('SELECT size,owner_id FROM portfolio_media WHERE id=?').bind(id).first<{size:number;owner_id:string}>();
  if(existing){
    if(existing.owner_id!==owner||existing.size!==size)throw conflict();
    return json({src:'/media/'+id,size,name},200);
  }
  const part=offset/chunkBytes;
  // Require consecutive blocks, including a verified first block.
  if(part && !(await db.prepare('SELECT 1 FROM portfolio_image_chunks WHERE media_id=? AND part=? AND length(bytes)=?').bind(id,part-1,chunkBytes).first()))throw conflict();
  const insert=db.prepare('INSERT OR IGNORE INTO portfolio_image_chunks(media_id,part,bytes) SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM portfolio_media WHERE id=?)');
  const batch:D1PreparedStatement[]=[];
  for(let i=0;i<bytes.length;i+=chunkBytes)batch.push(insert.bind(id,part+i/chunkBytes,bytes.slice(i,i+chunkBytes).buffer,id));
  const last=offset+bytes.length===size;
  if(last)batch.push(db.prepare(`INSERT OR IGNORE INTO portfolio_media(id,owner_id,name,mime,size,created_at)
    SELECT ?,?,?,?,?,? FROM portfolio_image_chunks WHERE media_id=?
    GROUP BY media_id HAVING COUNT(*)=? AND SUM(length(bytes))=?`).bind(id,owner,name,req.headers.get('content-type'),size,new Date().toISOString(),id,Math.ceil(size/chunkBytes),size));
  await db.batch(batch);
  if(!last)return json({next:offset+bytes.length},202);
  const saved=await db.prepare('SELECT size FROM portfolio_media WHERE id=? AND owner_id=?').bind(id,owner).first<{size:number}>();
  if(saved?.size!==size)throw conflict();
  return json({src:'/media/'+id,name,size},201);
}
