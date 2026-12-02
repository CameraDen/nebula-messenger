import { spawnSync,spawn } from 'node:child_process';
import { unlinkSync, mkdtempSync, mkdirSync, readdirSync, rmdirSync } from 'node:fs';
import { resolve } from 'node:path';
const artifactRoot=resolve('artifacts');mkdirSync(artifactRoot,{recursive:true});
const uploadDir=mkdtempSync(resolve(artifactRoot,'isolated-uploads-'));
function cleanUploads(){for(const file of readdirSync(uploadDir))unlinkSync(resolve(uploadDir,file));rmdirSync(uploadDir);}
const name=`e2e-${process.pid}.db`;
const port=process.env.E2E_PORT||'4173';
const env={...process.env,UPLOAD_DIR:uploadDir,MESSAGE_KEY_FILE:resolve(uploadDir,'test-key.json'),MESSAGE_BACKUP_DIR:uploadDir,DATABASE_URL:`file:./${name}`,PORT:port,HOST:'127.0.0.1',APP_ORIGIN:`http://nebula.test:${port}`};
if(spawnSync(process.execPath,['scripts/migrate.mjs'],{env,stdio:'inherit'}).status!==0)process.exit(1);
const child=spawn(process.execPath,['--import','tsx','server/index.ts'],{env,stdio:'inherit'});
function cleanup(){cleanUploads();for(const suffix of ['','-journal','-wal','-shm'])try{unlinkSync(resolve('prisma',name+suffix));}catch{}}
child.on('exit',code=>{cleanup();process.exit(code??0);});
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{child.kill(signal);});
