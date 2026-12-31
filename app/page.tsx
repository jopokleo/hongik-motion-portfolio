import home from '../content/pages/home.html?raw';
import HomeBoot from './home-boot';
import {db} from '@/lib/server';
import {readPortfolio} from '@/lib/repository';
import {cache} from 'react';
import {themeStyle} from '@/lib/theme-style';
export const dynamic='force-dynamic';
const getProfile=cache(async()=>(await readPortfolio(db())).data.profile);
export async function generateMetadata(){try{const profile=await getProfile();return {title:`${profile.name} — Motion & 3D Portfolio`,description:profile.bio.slice(0,160),robots:{index:!profile.draft,follow:!profile.draft}};}catch{return {title:'Motion & 3D Portfolio'};}}
export default async function Home(){
  const theme=await getProfile().then(p=>p.theme).catch(()=>undefined);
  const colors=themeStyle(theme);
  const body=home.match(/<body[^>]*>([\s\S]*)<\/body>/)?.[1].replace(/<script[\s\S]*?<\/script>/g,'')||'';
  return <><link rel="stylesheet" href={'/assets/style.css?v='+__APP_REVISION__}/><link rel="stylesheet" href="/assets/hero-video.css"/>
    {colors&&<><meta name="theme-color" content={theme?.bg}/><style id="portfolio-theme" dangerouslySetInnerHTML={{__html:colors}}/></>}
    <div dangerouslySetInnerHTML={{__html:body}}/><HomeBoot/></>;
}
