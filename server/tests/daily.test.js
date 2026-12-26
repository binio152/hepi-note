import assert from "node:assert/strict";
import {test} from "node:test";
import mongoose from "mongoose";
import {MongoMemoryReplSet} from "mongodb-memory-server";
import {createApp} from "../src/daily/app.js";
import {MOODS,MAX_IMAGE_BYTES} from "../src/daily/validation.js";
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8ZsAAAAASUVORK5CYII=","base64");
const image={name:"ảnh.png",mime:"image/png",data:png.toString("base64")};
const origin="http://localhost:5173",pw="Synthetic-password-123";
const config={production:false,trustProxy:false,clientOrigin:origin,cloudinaryUrl:null,vapidPublicKey:null,vapidPrivateKey:null,vapidSubject:null};
function fakeCloud(){
 const objects=new Map();let uploadCount=0,removeCount=0,failUpload=0,failRemove=0;
 return {objects,get uploadCount(){return uploadCount},get removeCount(){return removeCount},set failUpload(n){failUpload=n},set failRemove(n){failRemove=n},
  async upload({publicId,bytes,mime}){uploadCount++;objects.set(publicId,{bytes:Buffer.from(bytes),mime});if(failUpload-->0)throw Error("uncertain fake upload");return {publicId,format:"png",version:1,size:bytes.length}},
  async read(ref){const row=objects.get(ref.publicId);if(!row)throw Error("fake missing image");return Buffer.from(row.bytes)},
  async remove(ref){removeCount++;if(failRemove-->0)throw Error("fake delete retry");objects.delete(ref.publicId)}
 };
}
async function listen(app){
 const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
 return {server,base:"http://127.0.0.1:"+server.address().port+"/api"};
}
async function close(server){await new Promise(r=>server.close(()=>r()))}
function requester(base){
 return async (c,path,method="GET",body,opts={})=>{
  const headers={...(c.cookie?{Cookie:c.cookie}:{}),...(opts.noOrigin?{}:{Origin:opts.origin||origin}),...(body===undefined?{}:{"Content-Type":"application/json"})};
  const r=await fetch(base+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
  const cookie=r.headers.get("set-cookie");if(cookie)c.cookie=cookie.split(";")[0];
  const data=r.headers.get("content-type")?.includes("application/json")?await r.json():Buffer.from(await r.arrayBuffer());
  return {status:r.status,body:data,headers:r.headers};
 };
}
async function expectReq(p,status=200){const r=await p;assert.equal(r.status,status,JSON.stringify(r.body).slice(0,400));return r}
test("Daily API: Gregorian calendar, owner isolation, CAS, one day, image and backup",{timeout:240_000},async()=>{
 const mongo=await MongoMemoryReplSet.create({binary:{version:"7.0.24",downloadDir:process.env.MONGOMS_DOWNLOAD_DIR||"/tmp/hepi-note-mongo"},replSet:{count:1,storageEngine:"wiredTiger"},instanceOpts:[{launchTimeout:60000,args:["--nounixsocket","--setParameter","diagnosticDataCollectionEnabled=false"]}]});
 const conn=await mongoose.createConnection(mongo.getUri("hepi_daily_synthetic")).asPromise();
 const fake=fakeCloud(),a={},b={},c={};let nowMs=Date.now(),main,disabled;
 try{
  const app=await createApp({connection:conn,config,storage:fake,now:()=>new Date(nowMs)}),models=app.locals.models;
  main=await listen(app);const request=requester(main.base);
  const post=(c,path,body,opts)=>request(c,path,"POST",body,opts),patch=(c,path,body)=>request(c,path,"PATCH",body),del=(c,path,body)=>request(c,path,"DELETE",body);
  const load=async c=>(await expectReq(request(c,"/entries"))).body.entries;
  assert.deepEqual((await expectReq(request({},"/health"))).body,{ok:true});
  assert.deepEqual((await expectReq(request({},"/auth/me"))).body,{user:null});
  await expectReq(request({},"/entries"),401);
  await expectReq(post({},"/auth/register",{username:"no_origin",password:pw},{noOrigin:true}),403);
  await expectReq(post({},"/auth/register",{username:"bad_origin",password:pw},{origin:"https://evil.example"}),403);
  const ra=await expectReq(post(a,"/auth/register",{username:"DailyA",password:pw}),201);
  const rb=await expectReq(post(b,"/auth/register",{username:"DailyB",password:pw}),201);
  await expectReq(post(c,"/auth/register",{username:"DailyC",password:pw}),201);
  a.id=ra.body.user.id;b.id=rb.body.user.id;
  assert.match(ra.headers.get("set-cookie"),/^hepi_daily_session=/);assert.match(ra.headers.get("set-cookie"),/HttpOnly/);
  const session=await models.Session.findOne({ownerId:a.id}).lean();assert.match(session.tokenHash,/^[0-9a-f]{64}$/);assert(!a.cookie.includes(session.tokenHash));
  const user=await models.User.findById(a.id).select("+salt +passwordHash").lean();assert.match(user.passwordHash,/^[0-9a-f]{128}$/);assert(!JSON.stringify(user).includes(pw));
  await expectReq(post({},"/auth/login",{username:"DailyA",password:"wrong"}),401);
  await expectReq(post({},"/auth/register",{username:"dailya",password:pw}),409);
  // Strict literal Gregorian days including leap-century rule.
  for(const date of ["2026-02-29","1900-02-29","2026-13-01","2026-04-31","2026-1-01","0000-01-01","2026-01-01T00:00:00Z","2026-00-01","2026-01-00"]){
   await expectReq(post(a,"/entries",{date}),400);
  }
  const leap=(await expectReq(post(c,"/entries",{date:"2000-02-29"}),201)).body.entry;assert.equal(leap.date,"2000-02-29");
  let entry=(await expectReq(post(a,"/entries",{date:"2026-12-27",title:"Một ngày",content:"Dòng 1\nDòng 2",mood:"great",labels:["Cá nhân","Gia đình"]}),201)).body.entry;
  assert.equal(entry.revision,1);assert.equal(entry.date,"2026-12-27");assert.deepEqual(entry.labels,["Cá nhân","Gia đình"]);assert.equal(entry.trashedAt,null);
  const bEntry=(await expectReq(post(b,"/entries",{date:entry.date,title:"B original"}),201)).body.entry;
  assert.equal((await load(b)).length,1);
  assert.equal((await expectReq(request(b,"/entries/date/2026-12-27"))).body.entry.id,bEntry.id);
  assert.equal((await expectReq(request(a,"/entries/date/2026-12-27"))).body.entry.id,entry.id);
  assert.equal((await expectReq(request(a,"/entries/date/2026-01-01"))).body.entry,null);
  await expectReq(patch(b,"/entries/"+entry.id,{title:"stolen"}),404);
  await expectReq(del(b,"/entries/"+entry.id),404);
  assert.equal((await expectReq(post(a,"/entries",{date:entry.date}),409)).body.error.code,"date_exists");
  const race=await Promise.all([post(a,"/entries",{date:"2026-12-26",title:"race1"}),post(a,"/entries",{date:"2026-12-26",title:"race2"})]);
  assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
  for(const mood of MOODS){const r=await expectReq(patch(a,"/entries/"+entry.id,{mood,expectedRevision:entry.revision}));entry=r.body.entry;assert.equal(entry.mood,mood)}
  await expectReq(patch(a,"/entries/"+entry.id,{mood:"weird"}),400);
  await expectReq(patch(a,"/entries/"+entry.id,{date:"2026-12-25"}),400);
  await expectReq(patch(a,"/entries/"+entry.id,{labels:["Same","same"]}),400);
  await expectReq(patch(a,"/entries/"+entry.id,{ownerId:b.id}),400);
  await expectReq(patch(a,"/entries/"+entry.id,{title:"stale",expectedRevision:1}),409);
  const mut=await Promise.all([patch(a,"/entries/"+entry.id,{title:"tab1",expectedRevision:entry.revision}),patch(a,"/entries/"+entry.id,{title:"tab2",expectedRevision:entry.revision})]);
  assert.deepEqual(mut.map(r=>r.status).sort(),[200,409]);entry=mut.find(r=>r.status===200).body.entry;
  const stamp=new Date(nowMs).toISOString();
  entry=(await expectReq(patch(a,"/entries/"+entry.id,{trashedAt:stamp}))).body.entry;
  assert.equal(entry.trashedAt,stamp);await expectReq(post(a,"/entries",{date:entry.date}),409);
  entry=(await expectReq(patch(a,"/entries/"+entry.id,{trashedAt:null}))).body.entry;
  assert.equal(entry.trashedAt,null);await expectReq(del(a,"/entries/"+entry.id),409);
  // Authenticated image storage is isolated, no bytes or public URL in Mongo.
  const path="/entries/"+entry.id+"/attachments",initialUploads=fake.uploadCount;
  await expectReq(post(a,path,{...image,data:"broken"}),400);
  await expectReq(post(a,path,{...image,mime:"image/svg+xml"}),400);
  await expectReq(post(a,path,{...image,data:Buffer.alloc(MAX_IMAGE_BYTES+1).toString("base64")}),413);
  assert.equal(fake.uploadCount,initialUploads);
  entry=(await expectReq(post(a,path,{...image,expectedRevision:entry.revision}),201)).body.entry;
  const attach=entry.attachments[0],imagePath="/attachments/"+attach.id;
  assert.equal(attach.url,"/api"+imagePath);
  assert.deepEqual((await expectReq(request(a,imagePath))).body,png);
  await expectReq(request(b,imagePath),404);await expectReq(request({},imagePath),401);
  const ref=await models.Attachment.findById(attach.id).lean();assert.match(ref.publicId,/^hepi-daily\//);assert(!ref.bytes&&!ref.data);
  for(let i=1;i<4;i++)entry=(await expectReq(post(a,path,image),201)).body.entry;
  const maxRace=await Promise.all([post(a,path,image),post(a,path,image)]);
  assert.deepEqual(maxRace.map(r=>r.status).sort(),[201,409]);entry=maxRace.find(r=>r.status===201).body.entry;
  assert.equal(entry.attachments.length,5);assert.equal(fake.objects.size,5);
  // Backup reject/skip policies never replace existing dates or hijack images.
  const backup=(await expectReq(request(a,"/backup"))).body;assert.equal(backup.format,"hepi-daily-backup");assert.equal(backup.entries.length,2);assert.equal(backup.attachments.length,5);
  assert(backup.attachments.every(img=>img.data===image.data));assert(!JSON.stringify(backup).includes(ref.publicId));
  const before=fake.uploadCount;
  const reject=await expectReq(post(b,"/backup/import",{...backup,conflictPolicy:"reject"}),409);assert.equal(reject.body.error.code,"backup_date_conflict");assert.equal(fake.uploadCount,before);assert.equal((await load(b)).length,1);
  const skip=(await expectReq(post(b,"/backup/import",{...backup,conflictPolicy:"skip"}),201)).body;
  assert.deepEqual(skip.imported,{entries:1,attachments:0});assert.equal(skip.skipped,1);assert.equal(fake.uploadCount,before);
  assert.equal((await load(b)).find(x=>x.date===entry.date).title,"B original");
  const imported=(await expectReq(post(c,"/backup/import",backup),201)).body;assert.deepEqual(imported.imported,{entries:2,attachments:5});
  const copy=imported.entries.find(x=>x.date===entry.date);assert.notEqual(copy.id,entry.id);assert.deepEqual(copy.labels,entry.labels);assert.equal(copy.content,entry.content);
  assert.deepEqual((await expectReq(request(c,"/attachments/"+copy.attachments[0].id))).body,png);
  await expectReq(request(a,"/attachments/"+copy.attachments[0].id),404);
  const bad={...backup,attachments:backup.attachments.slice(1)};const count=fake.uploadCount;
  await expectReq(post(b,"/backup/import",{...bad,conflictPolicy:"skip"}),400);assert.equal(fake.uploadCount,count);
  // Failed delete remains durable, retry and permanent trash removal.
  fake.failRemove=1;
  entry=(await expectReq(del(a,path+"/"+attach.id))).body.entry;
  await expectReq(request(a,imagePath),404);
  assert.equal((await models.Attachment.findById(attach.id).lean()).status,"deleting");
  nowMs+=6*60*1000;await app.locals.imageCleanup();assert.equal(await models.Attachment.findById(attach.id),null);
  entry=(await expectReq(patch(a,"/entries/"+entry.id,{trashedAt:stamp}))).body.entry;
  await expectReq(del(a,"/entries/"+entry.id));assert(!((await load(a)).some(x=>x.id===entry.id)));
  await expectReq(post(a,"/entries",{date:entry.date}),201);
  disabled=await listen(await createApp({connection:conn,config,storage:null,now:()=>new Date(nowMs)}));
  const reqDisabled=requester(disabled.base);
  const plain=(await expectReq(reqDisabled(a,"/entries","POST",{date:"2025-01-01",content:"works without Cloudinary"}),201)).body.entry;
  assert.equal((await expectReq(reqDisabled(a,"/entries/"+plain.id+"/attachments","POST",image),503)).body.error.code,"cloudinary_not_configured");
  assert.equal((await expectReq(reqDisabled(c,"/backup"),503)).body.error.code,"cloudinary_not_configured");
  await expectReq(post(a,"/auth/logout"));assert.deepEqual((await expectReq(request(a,"/auth/me"))).body,{user:null});
  await expectReq(post(a,"/auth/login",{username:"DailyA",password:pw}));
  assert.equal((await expectReq(request(a,"/auth/me"))).body.user.id,a.id);
  nowMs+=31*86400000;assert.deepEqual((await expectReq(request(a,"/auth/me"))).body,{user:null});
  console.log("PASS private journal, Gregorian dates, duplicate day and CAS races, mood, trash/restore, Cloudinary mock, backup nonoverwrite, auth");
 }finally{if(main)await close(main.server);if(disabled)await close(disabled.server);await conn.dropDatabase();await conn.close();await mongo.stop()}
});
