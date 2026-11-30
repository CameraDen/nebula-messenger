import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

export const uploadDirectory=resolve(process.env.UPLOAD_DIR || 'uploads');
export function storagePath(key:string) {
  const path=resolve(uploadDirectory,key);
  if(!/^[0-9a-f-]{36}(\.webp)?$/.test(key)||dirname(path)!==uploadDirectory) throw new Error('Invalid storage key');
  return path;
}
export async function storeFile(bytes:Buffer,avatar=false) {
  await mkdir(uploadDirectory,{recursive:true});
  const key=randomUUID()+(avatar?'.webp':'');
  await writeFile(storagePath(key),bytes,{flag:'wx'});
  return key;
}
export async function removeStoredFile(key:string) {
  try{await unlink(storagePath(key));}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
}
