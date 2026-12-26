/** One process and Mongo client, two isolated databases/app routers.
 * Note's existing /api remains unchanged; Daily's frontend rewrites its
 * own /api requests to /api/daily. Separate cookie names and owner checks.
 */
import express from "express";
import {createApp as createNoteApp} from "./app.js";
import {createApp as createDailyApp} from "./daily/app.js";
export async function createSharedApp({noteConnection,dailyConnection,config,noteStorage,dailyStorage,now=()=>new Date(),staticDir=false,pushSend}){
 const [note,daily]=await Promise.all([
  createNoteApp({connection:noteConnection,config:config.note,storage:noteStorage,now,staticDir,pushSend}),
  createDailyApp({connection:dailyConnection,config:config.daily,storage:dailyStorage,now,apiPrefix:"/"})
 ]);
 const app=express();app.disable("x-powered-by");app.disable("etag");app.set("trust proxy",config.trustProxy??false);
 // Both FEs may check shared service readiness. No user data or status
 // details are exposed. App-specific health endpoints are also available.
 const origins=[config.note.clientOrigin,config.daily.clientOrigin].filter(Boolean);
 const health=(req,res)=>{
  res.set("Cache-Control","no-store");res.vary("Origin");
  const origin=req.get("origin");
  if(origin&&origins.includes(origin))res.set({"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true"});
  const ok=noteConnection.readyState===1&&dailyConnection.readyState===1;
  res.status(ok?200:503).json({ok});
 };
 app.get("/api/health",health);
 app.use("/api/daily",daily);
 app.use(note);
 app.locals.note=note.locals;app.locals.daily=daily.locals;
 app.locals.imageCleanup=()=>Promise.allSettled([note.locals.imageCleanup(),daily.locals.imageCleanup()]);
 app.locals.pushStart=note.locals.pushStart;app.locals.pushStop=note.locals.pushStop;app.locals.pushEnabled=note.locals.pushEnabled;
 return app;
}
