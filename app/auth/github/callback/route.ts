import { finish } from '@/lib/github-login';
export const dynamic='force-dynamic';
export function GET(request:Request) { return finish(request); }
