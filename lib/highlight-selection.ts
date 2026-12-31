export const highlightCount=6;
// A small RGB comparison grid is enough for scene changes, without keeping
// decoded full-sized frames in memory during local model inference.
export type Still={time:number;pixels:Uint8ClampedArray;quality:number;blob:Blob};

export function frameQuality(pixels:Uint8ClampedArray,width:number){
  let sum=0,square=0,edges=0,lit=0;
  const n=pixels.length/4;
  for(let i=0;i<pixels.length;i+=4){
    const y=(pixels[i]*.299+pixels[i+1]*.587+pixels[i+2]*.114);
    sum+=y;square+=y*y;
    if(y>15)lit++;
    if(i%(4*width))edges+=Math.abs(pixels[i+1]-pixels[i-3]);
    if(i>=4*width)edges+=Math.abs(pixels[i+1]-pixels[i+1-4*width]);
  }
  const mean=sum/n,contrast=Math.sqrt(Math.max(0,square/n-mean*mean));
  if(lit<n*.025||contrast<4||mean>253)return 0;
  return Math.min(contrast,68)*.28+Math.min(edges/n,42)*.55;
}

export function difference(a:Uint8ClampedArray,b:Uint8ClampedArray){
  let total=0;
  for(let i=0;i<a.length;i+=4){
    total+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
  }
  return total/(a.length*.75);
}

// Prefer locally identified key moments and sharp shots, then balance visual
// variety and temporal coverage. Keep the best cover even after time sorting.
export function chooseHighlights(stills:Still[],keyTimes:number[],limit=highlightCount){
  const selected:Still[]=[];
  const remaining=new Set(stills.filter(s=>s.quality>0));
  const span=Math.max(.1,...stills.map(s=>s.time));
  while(selected.length<Math.min(limit,highlightCount)&&remaining.size){
    let best:Still|undefined,top=-1;
    for(const s of remaining){
      const visual=Math.min(48,...selected.map(p=>difference(p.pixels,s.pixels)));
      if(visual<1.2)continue;
      const spacing=Math.min(1,...selected.map(p=>Math.abs(p.time-s.time)*6/span));
      const key=keyTimes.some(time=>Math.abs(time-s.time)<.015);
      const score=s.quality+(key?14:0)+visual*.75+spacing*19;
      if(score>top){top=score;best=s;}
    }
    if(!best)break;
    selected.push(best);remaining.delete(best);
  }
  const cover=selected[0];
  return {cover,frames:selected.sort((a,b)=>a.time-b.time)};
}
