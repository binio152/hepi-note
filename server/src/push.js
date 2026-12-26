/** Optional Web Push: generic reminder notifications only. No arbitrary
 * callback URLs, no note content in payloads, no outbound requests in tests. */
import mongoose from "mongoose";
import webpush from "web-push";
import {createECDH,ECDH,createHash,randomUUID} from "node:crypto";
import express from "express";
import {HttpError,duplicate,invalid} from "./errors.js";

const DAY=86400000, LOOKBACK=7*DAY, MAX_ATTEMPTS=3, CLAIM_MS=120000,
      MAX_DEVICES=10, BATCH=50, TICK_MS=60000;
const hash=value=>createHash("sha256").update(value).digest("hex");
const object=value=>value&&typeof value==="object"&&!Array.isArray(value);
function bytes(value,length){
 if(typeof value!=="string"||value.length!==Math.ceil(length*4/3)||!/^[A-Za-z0-9_-]+$/.test(value))return null;
 const result=Buffer.from(value,"base64url");
 return result.length===length&&result.toString("base64url")===value?result:null;
}
function validPoint(value){
 const point=bytes(value,65);
 if(!point||point[0]!==4)return false;
 try{ECDH.convertKey(point,"prime256v1");return true}catch{return false}
}
/** Strict HTTPS vendor endpoints. URL normalization alone would accept
 * credentials and explicit default ports: inspect the raw authority too. */
export function validatePushEndpoint(value){
 if(typeof value!=="string"||value.length>2048||/[\u0000-\u0020\u007f\\]/.test(value))invalid("Địa chỉ nhận thông báo không hợp lệ.");
 const authority=/^https:\/\/([a-zA-Z0-9.-]+)\//.exec(value);
 if(!authority)invalid("Địa chỉ nhận thông báo không hợp lệ.");
 let url;try{url=new URL(value)}catch{invalid("Địa chỉ nhận thông báo không hợp lệ.")}
 const host=url.hostname;
 const approved=host==="fcm.googleapis.com"||host==="updates.push.services.mozilla.com"||
  host==="push.services.mozilla.com"||host==="web.push.apple.com"||
  /^[a-z0-9-]+\.notify\.windows\.com$/.test(host);
 if(!approved||url.protocol!=="https:"||url.username||url.password||url.port||url.hash||url.pathname==="/")
  invalid("Dịch vụ nhận thông báo không được hỗ trợ.");
 // Bound accepted paths where the vendor endpoint structure is known.
 if(host==="fcm.googleapis.com"&&!url.pathname.startsWith("/fcm/send/"))invalid("Địa chỉ nhận thông báo không hợp lệ.");
 return url.href;
}
export function validatePushSubscription(value){
 if(!object(value)||!object(value.keys)||Object.keys(value).some(key=>!["endpoint","expirationTime","keys"].includes(key))||
  Object.keys(value.keys).some(key=>!["p256dh","auth"].includes(key)))invalid("Đăng ký thông báo chưa hợp lệ.");
 const endpoint=validatePushEndpoint(value.endpoint);
 if(!validPoint(value.keys.p256dh)||!bytes(value.keys.auth,16))invalid("Khóa thông báo chưa hợp lệ.");
 if(value.expirationTime!==undefined&&value.expirationTime!==null&&(!Number.isFinite(value.expirationTime)||value.expirationTime<0))invalid("Thời hạn thông báo chưa hợp lệ.");
 return {endpoint,endpointHash:hash(endpoint),p256dh:value.keys.p256dh,auth:value.keys.auth};
}
export function getVapidConfig(config){
 const publicKey=config?.vapidPublicKey?.trim(),privateKey=config?.vapidPrivateKey?.trim(),subject=config?.vapidSubject?.trim();
 if(!validPoint(publicKey)||!bytes(privateKey,32)||typeof subject!=="string"||subject.length>512)return null;
 if(!/^mailto:[^\s@]+@[^\s@]+$/.test(subject)){
  try{const url=new URL(subject);if(url.protocol!=="https:"||url.username||url.password||url.hash)return null}catch{return null}
 }
 try{
  const ecdh=createECDH("prime256v1");ecdh.setPrivateKey(bytes(privateKey,32));
  if(ecdh.getPublicKey().toString("base64url")!==publicKey)return null;
  return {publicKey,privateKey,subject};
 }catch{return null}
}
function pushModels(connection){
 const {Schema}=mongoose, oid=Schema.Types.ObjectId;
 const subscriptions=new Schema({
  ownerId:{type:oid,required:true},sessionId:{type:oid,required:true,index:true},
  endpointHash:{type:String,required:true,unique:true},endpoint:{type:String,required:true,select:false},
  p256dh:{type:String,required:true,select:false},auth:{type:String,required:true,select:false},
  createdAt:{type:Date,required:true},updatedAt:{type:Date,required:true},expiresAt:{type:Date,required:true}
 },{versionKey:false,collection:"hepi_note_push_subscriptions"});
 subscriptions.index({ownerId:1,createdAt:1});
 subscriptions.index({expiresAt:1},{expireAfterSeconds:0});
 const deliveries=new Schema({
  ownerId:{type:oid,required:true},noteId:{type:oid,required:true},subscriberId:{type:oid,required:true},
  dueAt:{type:Date,required:true},expiresAt:{type:Date,required:true},
  state:{type:String,enum:["pending","sending","sent","failed","cancelled"],required:true},
  attempts:{type:Number,required:true},nextAttempt:{type:Date,required:true},
  claim:{type:String,default:null},claimUntil:{type:Date,default:null}
 },{versionKey:false,collection:"hepi_note_push_deliveries"});
 deliveries.index({noteId:1,dueAt:1,subscriberId:1},{unique:true});
 deliveries.index({expiresAt:1},{expireAfterSeconds:0});
 const model=(name,schema)=>connection.models[name]??connection.model(name,schema);
 return {Subscription:model("HepiNotePushSubscription",subscriptions),Delivery:model("HepiNotePushDelivery",deliveries)};
}
const unavailable=()=>new HttpError(503,"push_unavailable","Thông báo đẩy chưa được cấu hình.");
const authRequired=()=>new HttpError(401,"auth_required","Vui lòng đăng nhập.");
function requestIdentity(req){
 if(!req.noteUser?.id||!req.noteSessionId)throw authRequired();
 return {ownerId:req.noteUser.id,sessionId:req.noteSessionId};
}
function endpointBody(body){
 if(!object(body)||Object.keys(body).length!==1)return invalid("Địa chỉ nhận thông báo không hợp lệ.");
 return hash(validatePushEndpoint(body.endpoint));
}
export async function createPushService({connection,models,config,now=()=>new Date(),send,logger=console}){
 const {Subscription,Delivery}=pushModels(connection),vapid=getVapidConfig(config);
 await Promise.all([Subscription,Delivery].map(async m=>{await m.init();await m.createIndexes()}));
 const enabled=!!vapid;
 // Explicit per-send VAPID config avoids global web-push state leakage.
 const sender=send??((subscription,payload)=>webpush.sendNotification(subscription,payload,{
  vapidDetails:vapid,TTL:3600,urgency:"normal",timeout:10000
 }));
 if(!enabled&&[config?.vapidPublicKey,config?.vapidPrivateKey,config?.vapidSubject].some(Boolean))
  logger.warn("Hepi Note: Web Push disabled; check optional VAPID settings.");
 const router=express.Router();
 router.get("/config",(_req,res)=>res.json({enabled,publicKey:enabled?vapid.publicKey:null}));
 router.post("/status",async(req,res)=>{
  const identity=requestIdentity(req),endpointHash=endpointBody(req.body);
  const registered=enabled&&!!await Subscription.exists({...identity,endpointHash});
  res.json({registered});
 });
 router.post("/subscribe",async(req,res)=>{
  const identity=requestIdentity(req);
  if(!enabled)throw unavailable();
  const value=validatePushSubscription(req.body),time=now();
  const session=await models.Session.findOne({_id:identity.sessionId,ownerId:identity.ownerId,expiresAt:{$gt:time}}).select({expiresAt:1}).lean();
  if(!session)throw authRequired();
  const existing=await Subscription.findOne({endpointHash:value.endpointHash}).select("+p256dh +auth").lean();
  // A browser subscription is device-specific. Never transfer another
  // account's subscription merely because somebody knows its endpoint.
  if(existing&&String(existing.ownerId)!==String(identity.ownerId))
   throw new HttpError(409,"push_device_in_use","Thông báo của thiết bị đang liên kết với tài khoản khác. Tắt rồi bật lại thông báo.");
  if(existing&&(existing.p256dh!==value.p256dh||existing.auth!==value.auth))
   throw new HttpError(409,"push_subscription_changed","Đăng ký thông báo đã thay đổi. Tắt rồi bật lại thông báo.");
  if(!existing){
   // Remove expired session registrations before device cap; the scheduler
   // also cleans these independently.
   const rows=await Subscription.find({ownerId:identity.ownerId}).select({sessionId:1}).limit(MAX_DEVICES+1).lean();
   if(rows.length>=MAX_DEVICES){
    const active=await models.Session.find({_id:{$in:rows.map(row=>row.sessionId)},ownerId:identity.ownerId,expiresAt:{$gt:time}}).select({_id:1}).lean();
    const activeIds=new Set(active.map(row=>String(row._id)));
    const stale=rows.filter(row=>!activeIds.has(String(row.sessionId))).map(row=>row._id);
    if(stale.length)await Subscription.deleteMany({_id:{$in:stale},ownerId:identity.ownerId});
    if(await Subscription.countDocuments({ownerId:identity.ownerId})>=MAX_DEVICES)
     throw new HttpError(409,"push_device_limit","Đã đạt giới hạn thiết bị nhận thông báo.");
   }
  }
  try{
   await Subscription.updateOne({endpointHash:value.endpointHash,ownerId:identity.ownerId},
    {$set:{...identity,updatedAt:time,expiresAt:session.expiresAt},$setOnInsert:{...value,createdAt:time}},
    {upsert:true});
  }catch(error){if(duplicate(error))throw new HttpError(409,"push_device_in_use","Thiết bị đã được liên kết.");throw error}
  res.json({registered:true});
 });
 router.post("/unsubscribe",async(req,res)=>{
  const identity=requestIdentity(req),endpointHash=endpointBody(req.body);
  await Subscription.deleteOne({...identity,endpointHash});res.json({registered:false});
 });
 async function revokeSession(sessionId){
  if(!sessionId)return;
  await Subscription.deleteMany({sessionId});
 }
 let running=null,stopped=false,timer=null;
 async function checkActive(sub,time){
  const active=await models.Session.exists({_id:sub.sessionId,ownerId:sub.ownerId,expiresAt:{$gt:time}});
  if(!active){await Subscription.deleteOne({_id:sub._id,sessionId:sub.sessionId});return false}
  return true;
 }
 function noteFilter(note){
  return {_id:note._id,ownerId:note.ownerId,remindAt:note.remindAt,archived:false,trashedAt:null};
 }
 async function deliver(note,sub,time){
  if(!await checkActive(sub,time))return false;
  const identity={ownerId:note.ownerId,noteId:note._id,subscriberId:sub._id,dueAt:note.remindAt};
  try{
   await Delivery.updateOne(identity,{$setOnInsert:{...identity,expiresAt:new Date(note.remindAt.getTime()+LOOKBACK+DAY),
    state:"pending",attempts:0,nextAttempt:time}},{upsert:true});
  }catch(error){if(!duplicate(error))throw error}
  const claim=randomUUID(),row=await Delivery.findOneAndUpdate({...identity,attempts:{$lt:MAX_ATTEMPTS},$or:[
   {state:"pending",nextAttempt:{$lte:time}},
   {state:"sending",claimUntil:{$lte:time}}
  ]},{$set:{state:"sending",claim,claimUntil:new Date(time.getTime()+CLAIM_MS)},$inc:{attempts:1}},{returnDocument:"after"}).lean();
  if(!row)return false;
  const finish=set=>Delivery.updateOne({_id:row._id,claim},{$set:{...set,claim:null,claimUntil:null}});
  // Re-check right before outbound IO. The note can be rescheduled,
  // archived, trashed, or the user can log out while other work is queued.
  const currentSub=await Subscription.findOne({_id:sub._id,ownerId:note.ownerId,sessionId:sub.sessionId}).select("+endpoint +p256dh +auth").lean();
  if(!currentSub||!await checkActive(currentSub,now())||!await models.Note.exists(noteFilter(note))){
   await finish({state:"cancelled"});return false;
  }
  try{
   // Revalidate even DB rows before network; never send arbitrary callbacks.
   const valid=validatePushSubscription({endpoint:currentSub.endpoint,keys:{p256dh:currentSub.p256dh,auth:currentSub.auth}});
   const payload=JSON.stringify({title:"Hepi Note",body:"Bạn có một lời nhắc ghi chú.",tag:"hepi-note-reminder-"+String(row._id)});
   await sender({endpoint:valid.endpoint,keys:{p256dh:valid.p256dh,auth:valid.auth}},payload);
   await finish({state:"sent"});
  }catch(error){
   const status=Number(error?.statusCode??error?.status??0);
   if(status===404||status===410){
    // Scoped deletion avoids deleting a re-registered device.
    await Subscription.deleteOne({_id:currentSub._id,sessionId:currentSub.sessionId,updatedAt:currentSub.updatedAt});
    await finish({state:"failed"});
   }else{
    const transient=!status||status===429||status>=500;
    const retry=transient&&row.attempts<MAX_ATTEMPTS;
    await finish({state:retry?"pending":"failed",nextAttempt:new Date(now().getTime()+TICK_MS*Math.pow(5,row.attempts-1))});
   }
  }
  return true;
 }
 async function run(){
  const time=now(),from=new Date(time.getTime()-LOOKBACK);let attempted=0;
  // Only recent due reminders are delivered; a new device never receives a
  // backlog from before the user opted in. Process bounded outbound batches.
  const cursor=models.Note.find({remindAt:{$gte:from,$lte:time},archived:false,trashedAt:null})
   .select({ownerId:1,remindAt:1}).sort({remindAt:1,_id:1}).lean().cursor();
  try{
   for await(const note of cursor){
    if(stopped||attempted>=BATCH)break;
    const subscriptions=await Subscription.find({ownerId:note.ownerId,createdAt:{$lte:note.remindAt}}).limit(MAX_DEVICES).lean();
    for(const sub of subscriptions){
     if(stopped||attempted>=BATCH)break;
     if(await deliver(note,sub,time))attempted++;
    }
   }
  }finally{await cursor.close().catch(()=>{})}
  return attempted;
 }
 function tick(){
  if(!enabled||stopped)return Promise.resolve(0);
  if(running)return running;
  running=run().finally(()=>{running=null});return running;
 }
 function start(){
  if(!enabled||timer||stopped)return;
  const check=()=>void tick().catch(()=>logger.warn("Hepi Note: reminder push will retry."));
  check();timer=setInterval(check,TICK_MS);timer.unref?.();
 }
 async function stop(){
  stopped=true;if(timer)clearInterval(timer);timer=null;
  if(running)await running.catch(()=>{});
 }
 return {router,enabled,tick,start,stop,revokeSession,Subscription,Delivery};
}
