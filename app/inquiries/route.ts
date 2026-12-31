import {renderPublic} from '@/lib/public-pages';
export const dynamic='force-dynamic';
export function GET(){return renderPublic('inquiries');}
