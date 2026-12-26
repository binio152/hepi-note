import test from "node:test";
import assert from "node:assert/strict";
import {createECDH,randomBytes} from "node:crypto";
import mongoose from "mongoose";
import express from "express";
import {MongoMemoryServer} from "mongodb-memory-server";
import {createModels,initModels} from "../src/models.js";
import {errorHandler} from "../src/errors.js";
import {createPushService,getVapidConfig,validatePushEndpoint,validatePushSubscription} from "../src/push.js";

function config(){
 const key=createECDH("prime256v1");key.generateKeys();
 return {vapidPublicKey:key.getPublicKey().toString("base64url"),vapidPrivateKey:key.getPrivateKey().toString("base64url"),vapidSubject:"mailto:synthetic@example.test"};
}
function subscription(id){
 const key=createECDH("prime256v1");key.generateKeys();
 return {endpoint:"https://fcm.googleapis.com/fcm/send/"+id,expirationTime:null,keys:{p256dh:key.getPublicKey().toString("base64url"),auth:randomBytes(16).toString("base64url")}};
}
test("strict official HTTPS endpoints and P256/auth validation; VAPID key pair",()=>{
 for(const endpoint of ["https://fcm.googleapis.com/fcm/send/token","https://updates.push.services.mozilla.com/wpush/v2/token","https://web.push.apple.com/Qtoken","https://wns2-par02p.notify.windows.com/w/?token=abc"])
  assert.equal(validatePushEndpoint(endpoint),endpoint);
 for(const endpoint of ["http://fcm.googleapis.com/fcm/send/token","https://fcm.googleapis.com:443/fcm/send/token",
  "https://user@fcm.googleapis.com/fcm/send/token","https://fcm.googleapis.com.evil.test/fcm/send/token",
  "https://169.254.169.254/","https://127.0.0.1/test","https://[::1]/test","https://localhost/test",
  "https://evil.test/notify.windows.com","https://fcm.googleapis.com/other/path",
  "https://fcm.googleapis.com/fcm/send/token#private","https://fcm.googleapis.com\\@evil.test/test",
  "https://fcm.googleapis.com/fcm/send/\nfoo","https://evilnotify.windows.com/test",
  "https://example.test/fcm/send/token","https://web.push.apple.com/","https://fcm.googleapis.com/fcm/send/token".padEnd(2050,"a")])
  assert.throws(()=>validatePushEndpoint(endpoint),error=>error.status===400,endpoint);
 const sub=subscription("validation");
 assert.equal(validatePushSubscription(sub).endpoint,sub.endpoint);
 for(const keys of [{...sub.keys,p256dh:"abc"},{...sub.keys,auth:"abc"},{...sub.keys,p256dh:Buffer.alloc(65).toString("base64url")},{...sub.keys,auth:sub.keys.auth+"="}])
  assert.throws(()=>validatePushSubscription({...sub,keys}),error=>error.status===400);
 assert.ok(getVapidConfig(config()));
 assert.equal(getVapidConfig({}),null);
 assert.equal(getVapidConfig({...config(),vapidPrivateKey:config().vapidPrivateKey}),null);
 assert.equal(getVapidConfig({...config(),vapidSubject:"http://localhost"}),null);
});
test("Mongo + HTTP scoped subscriptions, generic due sends, dedup, retries, reschedule, revocation", {timeout:120000},async t=>{
 const mongo=await MongoMemoryServer.create({binary:{version:"7.0.24",downloadDir:process.env.MONGOMS_DOWNLOAD_DIR||"/tmp/hepi-note-mongo"},instance:{args:["--nounixsocket","--setParameter","diagnosticDataCollectionEnabled=false"]}});
 t.after(()=>mongo.stop());
 const connection=await mongoose.createConnection(mongo.getUri()).asPromise();
 t.after(()=>connection.close());
 const models=createModels(connection);await initModels(models);
 let time=new Date(Date.now()+86400000),sent=[],sendFailure=new Map();
 const now=()=>new Date(time),advance=ms=>{time=new Date(time.getTime()+ms)};
 const ids=Array.from({length:4},()=>new mongoose.Types.ObjectId());
 const ownerA=ids[0],ownerB=ids[1],sessionA=ids[2],sessionB=ids[3];
 await models.Session.create([{_id:sessionA,ownerId:ownerA,tokenHash:"synthetic-a",createdAt:time,expiresAt:new Date(time.getTime()+30*86400000)},
  {_id:sessionB,ownerId:ownerB,tokenHash:"synthetic-b",createdAt:time,expiresAt:new Date(time.getTime()+30*86400000)}]);
 // A fake sender is the only outbound implementation; actual subscription
 // tokens and VAPID keys are generated solely in this isolated test.
 const fakeSend=async(sub,payload)=>{sent.push({sub,payload:JSON.parse(payload)});const error=sendFailure.get(sub.endpoint);if(error)throw {statusCode:error};};
 const vapid=config(),service=await createPushService({connection,models,config:vapid,now,send:fakeSend});
 t.after(()=>service.stop());
 const disabled=await createPushService({connection,models,config:{},now,send:()=>assert.fail("disabled service sent")});
 t.after(()=>disabled.stop());assert.equal(await disabled.tick(),0);
 const app=express();app.use(express.json());
 app.use((req,res,next)=>{
  if(req.headers["x-test-user"]==="a"){req.noteUser={id:String(ownerA)};req.noteSessionId=String(sessionA)}
  else if(req.headers["x-test-user"]==="b"){req.noteUser={id:String(ownerB)};req.noteSessionId=String(sessionB)}
  else return res.sendStatus(401);
  next();
 });app.use("/push",service.router);app.use("/disabled",disabled.router);app.use(errorHandler);
 const server=await new Promise(resolve=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s))});
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base="http://127.0.0.1:"+server.address().port;
 async function call(path,body,user="a",prefix="/push"){
  const response=await fetch(base+prefix+path,{method:body===undefined?"GET":"POST",headers:{"x-test-user":user,"content-type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
  return {status:response.status,json:await response.json().catch(()=>null)};
 }
 const get=await call("/config");assert.deepEqual(get.json,{enabled:true,publicKey:vapid.vapidPublicKey});
 assert.deepEqual((await call("/config",undefined,"a","/disabled")).json,{enabled:false,publicKey:null});
 const a=subscription("device-a"), b=subscription("device-b"),gone=subscription("gone"),retry=subscription("retry");
 assert.equal((await call("/subscribe",a,"", "/push")).status,401);
 assert.equal((await call("/subscribe",a,"a","/disabled")).status,503);
 assert.equal((await call("/subscribe",a)).status,200);
 assert.equal((await call("/subscribe",a)).status,200); // idempotent
 assert.equal((await call("/subscribe",a,"b")).status,409);
 assert.equal((await call("/subscribe",{...a,endpoint:"https://127.0.0.1/"})).status,400);
 assert.deepEqual((await call("/status",{endpoint:a.endpoint},"b")).json,{registered:false});
 assert.deepEqual((await call("/unsubscribe",{endpoint:a.endpoint},"b")).json,{registered:false});
 assert.deepEqual((await call("/status",{endpoint:a.endpoint})).json,{registered:true});
 assert.equal((await call("/subscribe",b,"b")).status,200);
 assert.equal((await call("/subscribe",gone)).status,200);
 assert.equal((await call("/subscribe",retry)).status,200);
 assert.equal(await service.Subscription.countDocuments(),4);
 const exposed=await service.Subscription.findOne({ownerId:ownerA}).lean();assert.equal(exposed.auth,undefined);assert.equal(exposed.endpoint,undefined);
 const note=async(ownerId,remindAt,extra={})=>models.Note.create({ownerId,kind:"text",title:"PRIVATE TITLE",content:"PRIVATE CONTENT",color:"paper",pinned:false,archived:false,trashedAt:null,createdAt:time,updatedAt:time,revision:1,remindAt,...extra});
 const due=new Date(time.getTime()+1000), aNote=await note(ownerA,due);
 await note(ownerB,due,{archived:true});await note(ownerB,due,{trashedAt:time});
 const bFuture=await note(ownerB,new Date(time.getTime()+3600000));
 await note(ownerA,new Date(time.getTime()-1000)); // predates opt-in
 assert.equal(await service.tick(),0);
 advance(2000);sendFailure.set(gone.endpoint,410);sendFailure.set(retry.endpoint,503);
 // Two worker instances competing use an atomic claim. No duplicate sends.
 const second=await createPushService({connection,models,config:vapid,now,send:fakeSend});t.after(()=>second.stop());
 await Promise.all([service.tick(),second.tick()]);
 assert.equal(sent.length,3);
 assert.equal(new Set(sent.map(row=>row.sub.endpoint)).size,3);
 assert.ok(sent.every(row=>row.payload.title==="Hepi Note"&&row.payload.body==="Bạn có một lời nhắc ghi chú."&&/^hepi-note-reminder-[a-f0-9]{24}$/.test(row.payload.tag)));
 assert.ok(sent.every(row=>!JSON.stringify(row.payload).includes("PRIVATE")));
 assert.equal(await service.Subscription.countDocuments({endpointHash:validatePushSubscription(gone).endpointHash}),0);
 await service.tick();assert.equal(sent.length,3);
 advance(60000);await service.tick();assert.equal(sent.length,4);
 advance(300000);await service.tick();assert.equal(sent.length,5);
 advance(2000000);await service.tick();assert.equal(sent.length,5);
 assert.equal(await service.Delivery.countDocuments({noteId:aNote._id,state:"sent"}),1);
 assert.equal(await service.Delivery.countDocuments({noteId:aNote._id,state:"failed"}),2);
 // Rescheduling same note date creates a new delivery identity.
 const newDue=new Date(time.getTime()+1000);await models.Note.updateOne({_id:aNote._id},{$set:{remindAt:newDue}});
 sendFailure.clear();advance(2000);await service.tick();assert.equal(sent.length,7);
 // Logout/session expiry: no sends even when a note becomes due.
 await service.revokeSession(sessionA);assert.equal(await service.Subscription.countDocuments({ownerId:ownerA}),0);
 await models.Session.deleteOne({_id:sessionB});await models.Note.updateOne({_id:bFuture._id},{$set:{remindAt:time}});
 await service.tick();assert.equal(sent.length,7);assert.equal(await service.Subscription.countDocuments({ownerId:ownerB}),0);
 assert.equal((await call("/unsubscribe",{endpoint:b.endpoint},"b")).status,200);
});

test("service worker ignores private payloads and external notification URLs; no fetch/cache handler",async()=>{
 const {readFile}=await import("node:fs/promises"),{runInNewContext}=await import("node:vm");
 const handlers=new Map(),notifications=[],opened=[],focused=[];
 const self={addEventListener:(type,fn)=>handlers.set(type,fn),skipWaiting:async()=>{},registration:{scope:"https://hepi.test/",showNotification:async(title,options)=>notifications.push({title,options})},
  clients:{claim:async()=>{},matchAll:async()=>[],openWindow:async url=>opened.push(url)}};
 runInNewContext(await readFile(new URL("../../client/public/sw.js",import.meta.url),"utf8"),{self,URL});
 assert.deepEqual([...handlers.keys()],["install","activate","push","notificationclick"]);
 const dispatch=async(type,properties={})=>{let task;handlers.get(type)({...properties,waitUntil:value=>task=value});await task};
 await dispatch("push",{data:{json:()=>({title:"private title",body:"private note",url:"https://evil.test/",tag:"hepi-note-reminder-"+"a".repeat(24)})}});
 assert.equal(notifications[0].title,"Hepi Note");assert.equal(notifications[0].options.body,"Bạn có một lời nhắc ghi chú.");
 assert.equal(notifications[0].options.tag,"hepi-note-reminder-"+"a".repeat(24));
 await dispatch("push",{data:{json:()=>{throw Error("invalid")}}});assert.equal(notifications[1].options.tag,"hepi-note-reminder");
 await dispatch("notificationclick",{notification:{close(){},data:{url:"https://evil.test/"}}});
 assert.deepEqual(opened,["https://hepi.test/"]);
 self.clients.matchAll=async()=>[{url:"https://evil.test/",focus:async()=>focused.push("foreign")},{url:"https://hepi.test/",focus:async()=>focused.push("same")}];
 await dispatch("notificationclick",{notification:{close(){}}});assert.deepEqual(focused,["same"]);assert.equal(opened.length,1);
});

test("full app cookie-authenticated push routes, origin guard, session replacement and logout", {timeout:120000},async()=>{
 const {createApp}=await import("../src/app.js");
 const mongo=await MongoMemoryServer.create({binary:{version:"7.0.24",downloadDir:process.env.MONGOMS_DOWNLOAD_DIR||"/tmp/hepi-note-mongo"},instance:{args:["--nounixsocket","--setParameter","diagnosticDataCollectionEnabled=false"]}});
 const connection=await mongoose.createConnection(mongo.getUri()).asPromise();
 let app,server;
 try{
  const origin="http://localhost:5173",vapid=config();
  app=await createApp({connection,config:{...vapid,clientOrigin:origin,production:false,trustProxy:false},storage:null,pushSend:()=>assert.fail("real push disabled in integration test")});
  server=await new Promise(resolve=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s))});
  const base="http://127.0.0.1:"+server.address().port+"/api";
  const clients={a:{},b:{}};
  async function call(client,path,body,options={}){
   const headers={"Content-Type":"application/json",...(client.cookie?{Cookie:client.cookie}:{}),...(options.noOrigin?{}:{Origin:options.origin||origin})};
   const response=await fetch(base+path,{method:body===undefined&&!options.post?"GET":"POST",headers,body:body===undefined?undefined:JSON.stringify(body)});
   const cookie=response.headers.get("set-cookie");if(cookie)client.cookie=cookie.split(";")[0];
   return {status:response.status,json:await response.json(),headers:response.headers};
  }
  const a=clients.a,b=clients.b,pw="SyntheticPushPassword-123";
  assert.equal((await call({},"/push/config")).status,401);
  assert.equal((await call(a,"/auth/register",{username:"PushA",password:pw})).status,201);
  assert.equal((await call(b,"/auth/register",{username:"PushB",password:pw})).status,201);
  const cfg=await call(a,"/push/config");assert.deepEqual(cfg.json,{enabled:true,publicKey:vapid.vapidPublicKey});assert.equal(cfg.headers.get("cache-control"),"no-store");
  const sub=subscription("actual-auth");
  assert.equal((await call(a,"/push/subscribe",sub,{origin:"https://evil.test"})).status,403);
  assert.equal((await call(a,"/push/subscribe",sub,{noOrigin:true})).status,403);
  assert.equal((await call(a,"/push/subscribe",sub)).status,200);
  assert.deepEqual((await call(a,"/push/status",{endpoint:sub.endpoint})).json,{registered:true});
  assert.deepEqual((await call(b,"/push/status",{endpoint:sub.endpoint})).json,{registered:false});
  assert.equal((await call(b,"/push/subscribe",sub)).status,409);
  assert.equal((await call(a,"/auth/login",{username:"PushA",password:pw})).status,200);
  assert.deepEqual((await call(a,"/push/status",{endpoint:sub.endpoint})).json,{registered:false});
  assert.equal((await call(a,"/push/subscribe",sub)).status,200);
  const other=subscription("other-user");
  assert.equal((await call(b,"/push/subscribe",other)).status,200);
  assert.equal((await call(a,"/auth/logout",undefined,{post:true})).status,200);
  assert.equal((await call(a,"/push/status",{endpoint:sub.endpoint})).status,401);
  assert.deepEqual((await call(b,"/push/status",{endpoint:other.endpoint})).json,{registered:true});
  const Push=connection.models.HepiNotePushSubscription;
  assert.equal(await Push.countDocuments(),1);
 }finally{if(app)await app.locals.pushStop();if(server)await new Promise(resolve=>server.close(resolve));await connection.close();await mongo.stop()}
});
