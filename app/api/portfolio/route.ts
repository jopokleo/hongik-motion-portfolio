import {publicPortfolio} from '@/lib/domain';
import {readPortfolio} from '@/lib/repository';
import {db,json,errorResponse} from '@/lib/server';
export const dynamic='force-dynamic';
export async function GET(){try{return json(publicPortfolio((await readPortfolio(db())).data));}catch(e){return errorResponse(e);}}
