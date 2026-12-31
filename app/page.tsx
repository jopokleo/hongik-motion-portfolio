import home from '../content/pages/home.html?raw';
import HomeBoot from './home-boot';
import {db} from '@/lib/server';
import {readPortfolio} from '@/lib/repository';
export const dynamic='force-dynamic';
export async function generateMetadata(){try{const {data}=await readPortfolio(db());return {title:`${data.profile.name} — Motion & 3D Portfolio`,description:data.profile.bio.slice(0,160),robots:{index:!data.profile.draft,follow:!data.profile.draft}};}catch{return {title:'Motion & 3D Portfolio'};}}
export default function Home(){
  const body=home.match(/<body[^>]*>([\s\S]*)<\/body>/)?.[1].replace(/<script[\s\S]*?<\/script>/g,'')||'';
  return <><link rel="stylesheet" href={'/assets/style.css?v='+__APP_REVISION__}/><link rel="stylesheet" href="/assets/hero-video.css"/><div dangerouslySetInnerHTML={{__html:body}}/><HomeBoot/></>;
}
