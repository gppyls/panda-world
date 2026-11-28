import { build } from 'esbuild';
import { cp, mkdir, writeFile } from 'node:fs/promises';
await mkdir('wechat-dist', { recursive: true });
await cp('public/audio', 'wechat-dist/audio', { recursive: true });
await build({entryPoints:['src/wechat.ts'],bundle:true,format:'iife',target:'es2020',outfile:'wechat-dist/game.js',minify:true});
await writeFile('wechat-dist/game.json',JSON.stringify({deviceOrientation:'landscape',showStatusBar:false},null,2));
await writeFile('wechat-dist/project.config.json',JSON.stringify({description:'三国小战场战斗原型',compileType:'game',appid:'touristappid',projectname:'panda-world',setting:{es6:true,minified:true}},null,2));
