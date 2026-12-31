import {planMediaChange} from './media-references.ts';
import rawSeed from '../content/seed.json' with {type:'json'};
import { portfolioSchema, type Portfolio } from './domain.ts';
export interface Statement {bind(...values:unknown[]):Statement;first<T=Record<string,unknown>>():Promise<T|null>;run():Promise<{meta:{changes:number}}>}
export interface Database {prepare(sql:string):Statement;batch(statements:Statement[]):Promise<{meta:{changes:number};results?:{size:number}[]}[]>}
const seed=portfolioSchema.parse({...rawSeed,categories:rawSeed.categories.filter(c=>c.id!=='all').map((c,i)=>({...c,parentId:null,order:i}))});
export async function readPortfolio(db:Database):Promise<{data:Portfolio;revision:number;updatedAt:string|null}>{
  const row=await db.prepare('SELECT payload, revision, updated_at FROM portfolio_documents WHERE id = ?').bind('main').first<{payload:string;revision:number;updated_at:string}>();
  return row?{data:portfolioSchema.parse(JSON.parse(row.payload)),revision:row.revision,updatedAt:row.updated_at}:{data:structuredClone(seed),revision:0,updatedAt:null};
}

// Check public visibility in SQLite without parsing and validating the entire
// portfolio JSON in JavaScript for every image request.
export async function isPublicMedia(db:Database, src:string):Promise<boolean>{
  const row=await db.prepare(`
    SELECT EXISTS (
      SELECT 1
      FROM portfolio_documents AS d, json_each(d.payload, '$.projects') AS project
      WHERE d.id = 'main'
        AND json_extract(project.value, '$.published') = 1
        AND (
          json_extract(project.value, '$.cover') = ?
          OR json_extract(project.value, '$.thumbnail') = ?
          OR EXISTS (
            SELECT 1 FROM json_each(project.value, '$.images') AS image
            WHERE json_extract(image.value, '$.src') = ?
          )
        )
    ) AS found
  `).bind(src,src,src).first<{found:number}>();
  return row?.found===1;
}

export class MissingMediaError extends Error {}

export async function savePortfolio(db:Database,data:Portfolio,revision:number){
  const current=await db.prepare('SELECT payload, revision FROM portfolio_documents WHERE id = ?')
    .bind('main').first<{payload:string;revision:number}>();
  if((current?.revision??0)!==revision)return null;
  const before:Portfolio=current?JSON.parse(current.payload):seed;
  const {remove,attach}=planMediaChange(before.projects,data.projects);
  const now=new Date().toISOString();
  // The entire batch runs as one transaction. Gate *every* mutation on the
  // same revision and new upload IDs. Another tab may have saved or cleaned
  // up media since the read above. Never delete on a rejected save.
  const guard="id='main' AND revision=?"+(attach.length?
    ' AND NOT EXISTS (SELECT 1 FROM json_each(?) WHERE value NOT IN (SELECT id FROM portfolio_media))':'');
  const params=attach.length?[revision,JSON.stringify(attach)]:[revision];
  const statements=[
    db.prepare('INSERT OR IGNORE INTO portfolio_documents (id,payload,revision,updated_at) VALUES (?,?,?,?)').bind('main',JSON.stringify(seed),0,now),
  ];
  if(remove.length){
    const matches='SELECT id FROM portfolio_media WHERE id IN (SELECT value FROM json_each(?)) AND EXISTS (SELECT 1 FROM portfolio_documents WHERE '+guard+')';
    const args=[JSON.stringify(remove),...params];
    statements.push(
      db.prepare('DELETE FROM portfolio_image_chunks WHERE media_id IN ('+matches+')').bind(...args),
      db.prepare('DELETE FROM portfolio_media WHERE id IN ('+matches+') RETURNING size').bind(...args),
    );
  }
  statements.push(db.prepare('UPDATE portfolio_documents SET payload=?,revision=revision+1,updated_at=? WHERE '+guard)
    .bind(JSON.stringify(data),now,...params));
  const result=await db.batch(statements);
  if(result.at(-1)?.meta.changes!==1){
    if(attach.length){
      const latest=await db.prepare('SELECT revision FROM portfolio_documents WHERE id=?').bind('main').first<{revision:number}>();
      if(latest?.revision===revision)throw new MissingMediaError('서버에서 찾을 수 없는 사진이 있습니다. 해당 사진을 다시 올려 주세요.');
    }
    return null;
  }
  const deleted=remove.length?result[2]:null;
  return {data,revision:revision+1,updatedAt:now,removedMedia:{
    count:deleted?.meta.changes??0,bytes:deleted?.results?.reduce((sum,row)=>sum+row.size,0)??0,
  }};
}
export async function pinOwner(db:Database,userId:string){
  await db.prepare('INSERT OR IGNORE INTO portfolio_admins (id,user_id) VALUES (?,?)').bind('owner',userId).run();
  const row=await db.prepare('SELECT user_id FROM portfolio_admins WHERE id = ?').bind('owner').first<{user_id:string}>();
  return row?.user_id===userId;
}
