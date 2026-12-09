import { logout } from '@/lib/github-login';
export const dynamic='force-dynamic';
export function POST(request:Request) { return logout(request); }
