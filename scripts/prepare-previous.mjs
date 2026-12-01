import {execFileSync} from 'node:child_process';
import {mkdirSync,existsSync,readFileSync,writeFileSync,symlinkSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';

export const baseline='7ccaf9560b390ac137f4e61f6a6c1eae3797d757';
export const previousRoot=resolve('artifacts','versions',baseline.slice(0,12));
const manifestPath=join(previousRoot,'snapshot-manifest.json');
const digest=path=>createHash('sha256').update(readFileSync(path)).digest('hex');

export function preparePrevious(){
  if(existsSync(manifestPath)){
    const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
    if(manifest.commit!==baseline)throw new Error('Unexpected snapshot commit');
    for(const [name,hash] of Object.entries(manifest.files))if(!existsSync(join(previousRoot,name))||digest(join(previousRoot,name))!==hash)throw new Error(`Previous snapshot was modified: ${name}`);
  }else{
    if(existsSync(join(previousRoot,'package.json')))throw new Error('Snapshot folder exists without a manifest; refusing to overwrite it');
    mkdirSync(previousRoot,{recursive:true});
    const archive=resolve('artifacts','versions',baseline.slice(0,12)+'.tar');
    writeFileSync(archive,execFileSync('git',['archive','--format=tar',baseline],{maxBuffer:20*1024*1024}));
    execFileSync('tar',['-xf',archive,'-C',previousRoot]);
    const names=execFileSync('git',['ls-tree','-r','--name-only',baseline],{encoding:'utf8'}).trim().split('\n');
    writeFileSync(manifestPath,JSON.stringify({commit:baseline,version:'1.2.0',files:Object.fromEntries(names.map(name=>[name,digest(join(previousRoot,name))]))},null,2));
  }
  const modules=join(previousRoot,'node_modules');
  const previousPackage=JSON.parse(readFileSync(join(previousRoot,'package.json'),'utf8'));
  const currentPackage=JSON.parse(readFileSync(resolve('package.json'),'utf8'));
  for(const key of ['dependencies','devDependencies','overrides'])if(JSON.stringify(previousPackage[key])!==JSON.stringify(currentPackage[key]))throw new Error('Demo dependency sets differ; use a separate installation of version 1.2.0');
  if(!existsSync(resolve('node_modules','tsx')))throw new Error('Install current dependencies first: npm ci');
  if(!existsSync(modules))symlinkSync(resolve('node_modules'),modules,process.platform==='win32'?'junction':'dir');
  return previousRoot;
}
