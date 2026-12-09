import rawSeed from '../content/seed.json' with {type:'json'};
import { portfolioSchema, type Portfolio } from './domain.ts';
export interface Statement {bind(...values:unknown[]):Statement;first<T=Record<string,unknown>>():Promise<T|null>;run():Promise<{meta:{changes:number}}>}
export interface Database {prepare(sql:string):Statement;batch(statements:Statement[]):Promise<{meta:{changes:number}}[]>}
const seed=portfolioSchema.parse({...rawSeed,categories:rawSeed.categories.filter(c=>c.id!=='all').map((c,i)=>({...c,parentId:null,order:i}))});
export async function readPortfolio(db:Database):Promise<{data:Portfolio;revision:number;updatedAt:string|null}>{
  const row=await db.prepare('SELECT payload, revision, updated_at FROM portfolio_documents WHERE id = ?').bind('main').first<{payload:string;revision:number;updated_at:string}>();
  return row?{data:portfolioSchema.parse(JSON.parse(row.payload)),revision:row.revision,updatedAt:row.updated_at}:{data:structuredClone(seed),revision:0,updatedAt:null};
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
