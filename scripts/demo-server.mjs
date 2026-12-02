import {spawn,spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {preparePrevious,baseline} from './prepare-previous.mjs';

const kind=process.argv[2];
if(!['previous','current'].includes(kind))throw new Error('Use previous or current');
const previous=kind==='previous',root=previous?preparePrevious():process.cwd();
const port=process.env.DEMO_PORT||(previous?'4175':'4176');
const data=resolve('artifacts','demo-data',kind);mkdirSync(data,{recursive:true});
const env={...process.env,DATABASE_URL:`file:${resolve(data,'demo.db').replaceAll('\\','/')}`,MESSAGE_KEY_FILE:resolve(data,'message-key.json'),UPLOAD_DIR:resolve(data,'uploads'),HOST:'127.0.0.1',PORT:port,APP_ORIGIN:`http://127.0.0.1:${port}`,NODE_ENV:'development'};
const version=JSON.parse(readFileSync(resolve(root,'package.json'),'utf8')).version;
env.MESSAGE_BACKUP_DIR=resolve(data,'backups');
function run(args,build=false){const result=spawnSync(process.execPath,args,{cwd:root,env:build?{...env,NODE_ENV:'production'}:env,stdio:'inherit'});if(result.status!==0)process.exit(result.status??1);}
run(['scripts/migrate.mjs']);
// Both versions share the generated Prisma Client. Additive current columns keep
// its queries compatible with the isolated old database; old app code is unchanged.
if(previous){
  const compatibility=spawnSync(process.execPath,['scripts/migrate.mjs'],{cwd:process.cwd(),env,stdio:'inherit'});
  if(compatibility.status!==0)process.exit(compatibility.status??1);
}
run(['node_modules/typescript/bin/tsc','--noEmit']);
run(['node_modules/vite/bin/vite.js','build'],true);
writeFileSync(resolve(data,'demo-manifest.json'),JSON.stringify({version,kind,origin:env.APP_ORIGIN,baseline:previous?baseline:null,isolatedDatabase:true},null,2));
console.log(`Demo ${version}: ${env.APP_ORIGIN} (${kind}; isolated data)`);
const child=spawn(process.execPath,['--import','tsx','server/index.ts'],{cwd:root,env,stdio:'inherit'});
child.on('error',error=>{console.error(error.message);process.exitCode=1;});
child.on('exit',code=>{process.exitCode=code??0;});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
