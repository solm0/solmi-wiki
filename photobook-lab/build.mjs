// Run with node photobook-lab/build.mjs. Only reads the public Photobook export.
import { readFile, writeFile, mkdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const here = path.dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(path.join(here, '../front/package.json'))('sharp');
const root = path.resolve(here, '../front/public');
const book = JSON.parse(await readFile(path.join(root, 'data/photobook_images.json'), 'utf8'));
const pool = new Map();
for (const post of book) {
  for (const entry of post.images) {
    if (entry.poster || entry.kind === 'video' || entry.type === 'video') continue;
    const url = entry.imageSrc;
    if (!/^\/media\/images\/[\w.-]+\.(webp|jpg|jpeg|gif|png)$/i.test(url)) continue;
    const id = path.basename(url).split('.')[0];
    if (!pool.has(id)) pool.set(id, {url});
  }
}
// Preserve sample identity and order across new Photobook exports.
const ids=JSON.parse(await readFile(path.join(here,'sample.json'),'utf8'));
if(ids.length!==300||new Set(ids).size!==300)throw Error('Expected 300 unique sample IDs.');
const sample=ids.map(id=>{
  if(!pool.has(id))throw Error('Fixed sample no longer included in Photobook: '+id);
  return pool.get(id);
});
const dest = path.join(here,'preview');
await mkdir(path.join(dest,'images'),{recursive:true});
const small = [];
const cacheFile=path.join(dest,'.sample');
const keys=await Promise.all(sample.map(async ({url})=>[url,(await stat(path.join(root,url))).mtimeMs]));
const signature=createHash('sha256').update(JSON.stringify(keys)).digest('hex');
const reuse=(await readFile(cacheFile,'utf8').catch(()=>''))===signature;
if(!reuse)await unlink(cacheFile).catch(e=>{if(e.code!=='ENOENT')throw e;});
let cursor=0;
async function worker(){
  while(cursor < sample.length){
    const index = cursor++;
    const source=sharp(path.join(root,sample[index].url),{animated:false}).rotate();
    const {width,height,orientation}=await source.metadata();
    const ratio=orientation>=5?height/width:width/height;
    if(reuse){
      try{
        const [bytes]=await Promise.all([64,224,640].map(size=>{
          const file=path.join(dest,'images',index+'-'+size+'.webp');
          return size===64?readFile(file):stat(file);
        }));
        small[index]=[ratio,bytes.toString('base64')];
        continue;
      }catch(e){if(e.code!=='ENOENT')throw e;}
    }
    for(const size of [64,224,640]){
      const bytes=await source.clone().resize(size,size,{fit:'inside',withoutEnlargement:true}).webp({quality:size===64?55:72}).toBuffer();
      if(size===64) small[index]=[ratio,bytes.toString('base64')];
      await writeFile(path.join(dest,'images',index+'-'+size+'.webp'),bytes);
    }
  }
}
await Promise.all(Array.from({length:4}, worker));
await writeFile(cacheFile,signature);
const load = name=>readFile(path.join(here,name),'utf8');
const [styles,script]=await Promise.all([load('style.css'),load('lab.js')]);
const page=(await load('template.html')).replace('/*STYLE*/',()=>styles).replace('/*IMAGES*/',()=>JSON.stringify(small)).replace('/*SCRIPT*/',()=>script);
await writeFile(path.join(dest,'index.html'),page);
console.log({included:pool.size,selected:sample.length,htmlBytes:Buffer.byteLength(page)});
