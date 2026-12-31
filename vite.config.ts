import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import vinext from 'vinext';
import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';
export default defineConfig({
  define: {
    __APP_REVISION__: JSON.stringify(['app.js','style.css','inquiries.js','inquiries.css'].reduce((hash,name)=>hash.update(readFileSync('public/assets/'+name)),createHash('sha256')).digest('hex').slice(0,12)),
    __LEGACY_COVERS__: existsSync('.sites-runtime/covers.json') ? readFileSync('.sites-runtime/covers.json','utf8') : '{}' },
  plugins: [vinext(), cloudflare({
    configPath: './wrangler.json',
    viteEnvironment: {name: 'rsc', childEnvironments: ['ssr']},
    inspectorPort: false,
  })],
});
