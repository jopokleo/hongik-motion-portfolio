import { GET as imageResponse } from '@/app/media/[id]/route';
import { adminIdentity, errorResponse } from '@/lib/server';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, context: {params: Promise<{id: string}>}) {
  try {
    await adminIdentity();
    return imageResponse(request, context);
  } catch (error) { return errorResponse(error); }
}
