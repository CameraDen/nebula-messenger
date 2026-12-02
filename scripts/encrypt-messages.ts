import {encryptExistingMessages} from '../server/encryption-maintenance';
import {db} from '../server/db';
try{console.log(`Message encryption ready; converted: ${await encryptExistingMessages()}`);}
catch(error){console.error((error as Error).message);process.exitCode=1;}
finally{await db.$disconnect();}
