import rawSeed from '../content/seed.json' with {type:'json'};
import { portfolioSchema, type Portfolio } from './domain.ts';
export interface Statement {bind(...values:unknown[]):Statement;first<T=Record<string,unknown>>():Promise<T|null>;run():Promise<{meta:{changes:number}}>}
export interface Database {prepare(sql:string):Statement;batch(statements:Statement[]):Promise<{meta:{changes:number}}[]>}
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

export async function savePortfolio(db:Database,data:Portfolio,revision:number){
  const now=new Date().toISOString();
  const result=await db.batch([
    db.prepare('INSERT OR IGNORE INTO portfolio_documents (id,payload,revision,updated_at) VALUES (?,?,?,?)').bind('main',JSON.stringify(seed),0,now),
    db.prepare('UPDATE portfolio_documents SET payload = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?').bind(JSON.stringify(data),now,'main',revision),
  ]);
  if(result[1].meta.changes!==1)return null;
  return {data,revision:revision+1,updatedAt:now};
}
export async function pinOwner(db:Database,userId:string){
  await db.prepare('INSERT OR IGNORE INTO portfolio_admins (id,user_id) VALUES (?,?)').bind('owner',userId).run();
  const row=await db.prepare('SELECT user_id FROM portfolio_admins WHERE id = ?').bind('owner').first<{user_id:string}>();
  return row?.user_id===userId;
}
