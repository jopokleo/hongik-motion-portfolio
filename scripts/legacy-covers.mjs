// Only unconverted public covers need a build-time preview. Never publish
// these in /public: the media handler still checks D1 on each request.
import {mkdirSync, writeFileSync} from 'node:fs';
const origin = 'https://hongik-motion-portfolio.jopokleo.workers.dev';
const previews = {};
let input = 0, output = 0;
const deadline = AbortSignal.timeout(45000);
async function read(path, limit) {
  const response = await fetch(origin + path, {
    redirect:'error', signal:AbortSignal.any([deadline, AbortSignal.timeout(10000)])
  });
  if (!response.ok || Number(response.headers.get('content-length')) > limit) throw Error('Unavailable');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw Error('Too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
try {
  const {default:sharp} = await import('sharp');
  const {projects} = JSON.parse((await read('/api/portfolio', 3*1024*1024)).toString());
  const covers = [...new Set(projects.filter(p => p.published && !p.thumbnail &&
    /^\/media\/[a-z0-9-]+\.(jpg|png|webp)$/.test(p.cover)).map(p => p.cover))].slice(0,12);
  for (const path of covers) {
    if (deadline.aborted) break;
    try {
      const original = await read(path, 8*1024*1024);
      const thumb = await sharp(original,{limitInputPixels:50000000}).rotate()
        .resize({width:640,withoutEnlargement:true}).webp({quality:84}).toBuffer();
      if (thumb.length >= original.length || output + thumb.length > 384*1024) continue;
      previews[path] = thumb.toString('base64');
      input += original.length;
      output += thumb.length;
    } catch { console.warn('Cover unavailable. Using original.'); }
  }
} catch { console.warn('Preview generation unavailable. Using originals.'); }
mkdirSync('.sites-runtime',{recursive:true});
writeFileSync('.sites-runtime/covers.json', JSON.stringify(previews));
console.log('Public cover previews:', Object.keys(previews).length, 'original bytes:', input, 'WebP bytes:', output);
