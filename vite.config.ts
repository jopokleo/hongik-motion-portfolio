import {existsSync,readFileSync} from 'node:fs';
import vinext from 'vinext';
import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';
export default defineConfig({
  define: {__LEGACY_COVERS__: existsSync('.sites-runtime/covers.json') ? readFileSync('.sites-runtime/covers.json','utf8') : '{}' },
  plugins: [vinext(), cloudflare({
    configPath: './wrangler.json',
    viteEnvironment: {name: 'rsc', childEnvironments: ['ssr']},
    inspectorPort: false,
  })],
});
