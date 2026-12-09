import {renderPublic} from '@/lib/public-pages';
export const dynamic='force-dynamic';
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){return renderPublic('project',(await params).id);}
