export class ApiError extends Error {constructor(public status:number,message:string){super(message);}}
export async function api<T>(path:string,body?:unknown):Promise<T> {
  const response=await fetch(`/api${path}`,{credentials:'include',...(body!==undefined?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  const data=await response.json();
  if(!response.ok)throw new ApiError(response.status,data.error||'Ошибка запроса');
  return data;
}

export function uploadFile<T>(path:string,file:File,signal:AbortSignal,onProgress:(value:number)=>void):Promise<T> {
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();
    const abort=()=>xhr.abort();
    if(signal.aborted){reject(new DOMException('Загрузка отменена','AbortError'));return;}
    signal.addEventListener('abort',abort,{once:true});
    xhr.open('POST',`/api${path}`);xhr.withCredentials=true;
    xhr.setRequestHeader('Content-Type','application/octet-stream');
    xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name));
    xhr.upload.onprogress=event=>{if(event.lengthComputable)onProgress(Math.round(event.loaded/event.total*100));};
    xhr.onload=()=>{
      signal.removeEventListener('abort',abort);
      try{
        const data=JSON.parse(xhr.responseText);
        if(xhr.status>=200&&xhr.status<300)resolve(data);
        else reject(new ApiError(xhr.status,data.error||'Не удалось загрузить файл'));
      }catch{reject(new Error('Сервер вернул некорректный ответ'));}
    };
    xhr.onerror=()=>{signal.removeEventListener('abort',abort);reject(new Error('Не удалось загрузить файл. Проверьте соединение.'));};
    xhr.onabort=()=>{signal.removeEventListener('abort',abort);reject(new DOMException('Загрузка отменена','AbortError'));};
    xhr.send(file);
  });
}
