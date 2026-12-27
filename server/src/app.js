import express from "express";
import {existsSync} from "node:fs";
import {join,resolve} from "node:path";
import {HttpError,errorHandler} from "./errors.js";
import {createModels,initModels} from "./models.js";
import {createAuth} from "./auth.js";
import {cloudinaryStorage,createImageService} from "./storage.js";
import {createNotes} from "./notes.js";
import {createBackup} from "./backup.js";
import {createPushService} from "./push.js";
/** Exact origin check for cookie-authenticated writes, including login.
 * Browser requests are same-origin (prod/Vercel proxy), with an optional
 * explicitly configured dev/front-end origin. */
function sameOrigin(req,origin){
 try{return new URL(req.protocol+"://"+req.get("host")).origin===origin}catch{return false}
}
function originGuard(config){
 return (req,res,next)=>{
  const origin=req.get("origin"),allowed=typeof origin==="string"&&origin!=="null"&&
   (origin===config.clientOrigin||(config.allowSameOrigin!==false&&sameOrigin(req,origin)));
  res.vary("Origin");
  if(origin&&!allowed)return next(new HttpError(403,"origin_not_allowed","Nguồn yêu cầu không được phép."));
  if(allowed)res.set({"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true",
   "Access-Control-Allow-Methods":"GET,POST,PATCH,DELETE,OPTIONS","Access-Control-Allow-Headers":"Content-Type","Access-Control-Max-Age":"600"});
  if(req.method==="OPTIONS")return res.sendStatus(204);
  if(!["GET","HEAD"].includes(req.method)&&!allowed)return next(new HttpError(403,"origin_required","Yêu cầu cần nguồn hợp lệ."));
  next();
 };
}
export async function createApp({connection,config,storage,now=()=>new Date(),staticDir=false,pushSend}){
 const models=createModels(connection);await initModels(models);
 const adapter=storage===undefined?cloudinaryStorage(config.cloudinaryUrl):storage;
 const push=await createPushService({connection,models,config,now,send:pushSend});
 const images=createImageService(models,adapter,now),auth=createAuth(models,config,now,{onEndSession:push.revokeSession}),notes=createNotes(models,connection,images,now),backup=createBackup(models,connection,images,notes,now);
 const app=express();
 app.disable("x-powered-by");app.disable("etag");
 app.set("trust proxy",config.trustProxy??false);
 app.locals.imageCleanup=()=>images.flush();
 app.locals.models=models;
 app.locals.pushTick=push.tick;app.locals.pushStart=push.start;app.locals.pushStop=push.stop;app.locals.pushEnabled=push.enabled;
 app.use((_req,res,next)=>{res.set({"X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"same-origin","Permissions-Policy":"camera=(), microphone=(), geolocation=()"});next()});
 const api=express.Router();
 api.use((_req,res,next)=>{res.set("Cache-Control","no-store");next()});
 api.use(originGuard(config));
 api.get("/health",(_req,res)=>res.status(connection.readyState===1?200:503).json({ok:connection.readyState===1}));
 api.get("/auth/me",auth.me);
 api.post("/auth/register",express.json({limit:"16kb"}),auth.register);
 api.post("/auth/login",express.json({limit:"16kb"}),auth.login);
 api.post("/auth/logout",auth.logout);
 api.use(auth.requireUser);
 // Large backup request parsing is allowed only after authentication.
 api.post("/backup/import",express.json({limit:"32mb"}),backup.importBackup);
 api.use(express.json({limit:"4mb"}));
 api.use("/push",push.router);
 api.get("/notes",notes.list);
 api.post("/notes/order",notes.reorder);
 api.post("/notes",notes.create);
 api.patch("/notes/:id",notes.patch);
 api.delete("/notes/:id",notes.erase);
 api.post("/labels",notes.createLabel);
 api.patch("/labels/:id",notes.renameLabel);
 api.delete("/labels/:id",notes.deleteLabel);
 api.post("/notes/:id/attachments",notes.attach);
 api.delete("/notes/:id/attachments/:attachmentId",notes.removeAttachment);
 api.get("/attachments/:id",notes.attachment);
 api.get("/backup",backup.exportBackup);
 api.use((_req,_res,next)=>next(new HttpError(404,"not_found","Không tìm thấy đường dẫn.")));
 app.use("/api",api);
 // Optional same-origin deployment: serve only the compiled FE dist, never
 // source, .env, or backup files from the private server directory.
 if(staticDir){
  const dir=resolve(staticDir),index=join(dir,"index.html");
  if(existsSync(index)){
   app.use(express.static(dir,{dotfiles:"deny",index:"index.html",fallthrough:true}));
   app.use((req,res,next)=>{
    if((req.method==="GET"||req.method==="HEAD")&&req.accepts("html")&&!req.path.includes("."))return res.sendFile(index);
    next();
   });
  }
 }
 app.use((_req,_res,next)=>next(new HttpError(404,"not_found","Không tìm thấy đường dẫn.")));
 app.use(errorHandler);
 return app;
}
