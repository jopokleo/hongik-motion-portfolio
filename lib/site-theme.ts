import {z} from 'zod';

export const hexColor=/^#[0-9a-f]{6}$/i;
const color=z.string().regex(hexColor,'색상은 #과 여섯 자리의 16진수로 입력해 주세요.').transform(s=>s.toLowerCase());
export const themeSchema=z.object({
  bg:color,surface:color,text:color,muted:color,accent:color,end:color,
}).strict();
export type SiteTheme=z.infer<typeof themeSchema>;

function palette(name:string,bg:string,surface:string,text:string,muted:string,accent:string,end:string){
  return {name,colors:{bg,surface,text,muted,accent,end}};
}
export const palettes=[
  palette('미드나이트 블루','#070b14','#101a2b','#edf2ff','#a2b1cc','#9bd6ff','#ad8cff'),
  palette('화이트 모노','#ffffff','#f3f3f3','#101010','#555555','#000000','#363636'),
  palette('차콜 블랙','#0d0d0d','#1c1c1c','#ffffff','#b4b4b4','#ffffff','#bcbcbc'),
  palette('노르딕 블루','#eceff4','#ffffff','#2e3440','#4c566a','#254d7c','#24636c'),
  palette('아이보리 테라코타','#fbf6ee','#f4eadc','#30221b','#705344','#983a1e','#873453'),
  palette('세이지 그린','#f2f6ef','#e3ecdf','#172e25','#475f54','#126046','#385b17'),
  palette('플럼 라벤더','#1e192b','#30263f','#f5ecff','#cabcda','#cba6f7','#f5c2e7'),
  palette('오닉스 골드','#171511','#26221b','#fff8e6','#c4b8a1','#f3d896','#ffad6f'),
];
export const originalTheme=palettes[0].colors;
export const colorFields={bg:'배경',surface:'패널',text:'본문',muted:'보조 글자',accent:'강조색 1',end:'강조색 2'};
export const colorKeys=Object.keys(colorFields) as (keyof SiteTheme)[];
export const sameTheme=(a:SiteTheme=originalTheme,b:SiteTheme=originalTheme)=>colorKeys.every(k=>a[k]===b[k]);

const channels=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
function luminance(hex:string){
  const [r,g,b]=channels(hex).map(n=>n/255<=0.04045?n/3294.6:((n/255+0.055)/1.055)**2.4);
  return 0.2126*r+0.7152*g+0.0722*b;
}
export function contrast(a:string,b:string){
  const x=luminance(a),y=luminance(b);
  return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);
}
function mix(a:string,b:string,t:number){
  const target=channels(b);
  return '#'+channels(a).map((v,i)=>Math.round(v+(target[i]-v)*t).toString(16).padStart(2,'0')).join('');
}
export function ink(bg:string){
  return contrast(bg,'#ffffff')>contrast(bg,'#000000')?'#ffffff':'#000000';
}
const foregrounds=['text','muted','accent','end'] as const;
export function lowContrast(t:SiteTheme){
  return foregrounds.filter(k=>contrast(t[k],t.bg)<4.5||contrast(t[k],t.surface)<4.5||ink(t[k])===ink(t.bg));
}
// Never change the chosen background. Move other colors only as far as needed.
export function adjustContrast(theme:SiteTheme):SiteTheme{
  const t={...theme},target=ink(t.bg);
  function toward(from:string,to:string,ok:(s:string)=>boolean){
    for(let i=0;i<=100;i++){
      const next=mix(from,to,i/100);
      if(ok(next))return next;
    }
    return to;
  }
  t.surface=toward(t.surface,t.bg,s=>contrast(s,target)>=4.5&&ink(s)===target);
  for(const k of foregrounds)t[k]=toward(t[k],target,s=>contrast(s,t.bg)>=4.5&&contrast(s,t.surface)>=4.5&&ink(s)!==target);
  return t;
}
