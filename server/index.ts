import 'dotenv/config';
import { createApp } from './app';
import { db } from './db';
const {http,io}=createApp();
const port=Number(process.env.PORT||3001);
const host=process.env.HOST||'0.0.0.0';
http.once('error',(error:NodeJS.ErrnoException)=>{
  if(error.code==='EADDRINUSE'){
    console.error(`\nПорт ${port} уже занят. Возможно, мессенджер уже запущен.\nОстановите предыдущий сервер (Ctrl+C в его окне) и повторите запуск.\n`);
  }else console.error(`Не удалось запустить сервер: ${error.message}`);
  void db.$disconnect().finally(()=>process.exit(1));
});
http.listen(port, host, () => {
  console.log(`Nebula: ${process.env.APP_ORIGIN||`http://127.0.0.1:${port}`}`);
});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>io.close(()=>{void db.$disconnect().then(()=>process.exit(0));}));
