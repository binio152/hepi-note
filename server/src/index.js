import mongoose from "mongoose";
import {fileURLToPath} from "node:url";
import {readSharedConfig} from "./config.js";
import {createSharedApp} from "./shared.js";
let connection,server,cleanupTimer,app,stopping=false;
try{
 const config=readSharedConfig();
 try{connection=await mongoose.createConnection(config.mongoUri,{serverSelectionTimeoutMS:12_000,dbName:config.noteDb,maxPoolSize:20,minPoolSize:0,maxIdleTimeMS:60_000,waitQueueTimeoutMS:10_000}).asPromise()}
 catch{throw Error("Không kết nối được MongoDB. Hãy kiểm tra MONGODB_URI và quyền mạng.")}
 const noteConnection=connection,dailyConnection=connection.useDb(config.dailyDb,{useCache:true});
 const habitConnection=config.habit.enabled?connection.useDb(config.habitDb,{useCache:true}):undefined;
 app=await createSharedApp({noteConnection,dailyConnection,habitConnection,config,staticDir:fileURLToPath(new URL("../../client/dist",import.meta.url))});
 server=app.listen(config.port,"0.0.0.0",()=>console.log("Hepi shared API đang chạy ở cổng "+config.port));
 const cleanup=()=>app.locals.imageCleanup().catch(()=>console.warn("Hepi: cleanup will retry"));
 void cleanup();cleanupTimer=setInterval(cleanup,60_000);cleanupTimer.unref();app.locals.pushStart();
 async function stop(){if(stopping)return;stopping=true;clearInterval(cleanupTimer);await app.locals.pushStop();await new Promise(resolve=>server.close(resolve));await connection.close();}
 process.once("SIGTERM",()=>void stop());process.once("SIGINT",()=>void stop());
}catch(error){
 console.error(error instanceof Error&&(/^(Cần cấu hình|PORT |TRUST_PROXY |CLIENT_ORIGIN |NOTE_CLIENT_ORIGIN |DAILY_CLIENT_ORIGIN |HABIT_CLIENT_ORIGIN |CLOUDINARY_URL |Không kết nối)/.test(error.message))?error.message:"Không thể khởi động Hepi API. Hãy kiểm tra cấu hình và MongoDB.");
 if(connection)await connection.close().catch(()=>{});
 process.exitCode=1;
}
