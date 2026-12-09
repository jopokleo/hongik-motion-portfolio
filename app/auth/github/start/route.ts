import { start } from '@/lib/github-login';
export const dynamic='force-dynamic';
export function GET(request:Request) { return start(request); }
