import { build } from 'esbuild'; import { cp, mkdir, copyFile } from 'node:fs/promises';
const dev = process.argv.includes('--dev'); await mkdir('public/fonts', { recursive: true });
for (const [p, w] of [['sofia-sans-extra-condensed', 700], ['sofia-sans-extra-condensed', 900], ['sofia-sans', 400], ['sofia-sans', 700]]) for (const s of ['latin', 'latin-ext']) await copyFile(`node_modules/@fontsource/${p}/files/${p}-${s}-${w}-normal.woff2`, `public/fonts/${p}-${s}-${w}.woff2`);
const o = { bundle: true, minify: !dev, format: 'esm', target: 'es2022', legalComments: 'none', logLevel: 'warning' };
await build({ ...o, entryPoints: ['src/main.js'], outfile: 'public/game.js' });
if (dev) await build({ ...o, entryPoints: ['src/lab.js'], outfile: 'public/lab.js' });
console.log('built');
