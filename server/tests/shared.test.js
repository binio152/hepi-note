import assert from "node:assert/strict";
import {test} from "node:test";
import {createServer,request as httpRequest} from "node:http";
import mongoose from "mongoose";
import {MongoMemoryReplSet} from "mongodb-memory-server";
import {createSharedApp} from "../src/shared.js";
import {readSharedConfig} from "../src/config.js";
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8ZsAAAAASUVORK5CYII=","base64");
function cloud(){
 const objects=new Map();
 return {objects,async upload({publicId,bytes}){objects.set(publicId,Buffer.from(bytes));return {publicId,format:"png",size:bytes.length}},async read(ref){return objects.get(ref.publicId)},async remove(ref){objects.delete(ref.publicId)}};
}
async function listen(server){server.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));return "http://127.0.0.1:"+server.address().port}
const close=server=>new Promise(r=>server.close(r));
function proxy(prefix){
 let target;
 const server=createServer((req,res)=>{
  if(!target||!req.url.startsWith("/api/")){res.writeHead(404).end();return}
  const request=httpRequest(target+prefix+req.url.slice(4),{method:req.method,headers:{...req.headers,host:new URL(target).host}},response=>{res.writeHead(response.statusCode,response.headers);response.pipe(res)});
  request.on("error",()=>res.writeHead(502).end());req.pipe(request);
 });
 return {server,setTarget:value=>{target=value}};
}
async function call(base,c,path,method="GET",body,origin=base){
 const response=await fetch(base+path,{method,headers:{...(c.cookie?{Cookie:c.cookie}:{}),Origin:origin,...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const cookie=response.headers.get("set-cookie");if(cookie)c.cookie=cookie.split(";")[0];
 return {status:response.status,body:response.headers.get("content-type")?.includes("application/json")?await response.json():Buffer.from(await response.arrayBuffer()),headers:response.headers};
}
async function ok(p,status=200){const r=await p;assert.equal(r.status,status,JSON.stringify(r.body).slice(0,300));return r}
test("shared backend uses one Mongo client, distinct DBs, two same-origin frontend rewrites, independent auth, images and CORS",{timeout:180000},async()=>{
 const mongo=await MongoMemoryReplSet.create({binary:{version:"7.0.24",downloadDir:process.env.MONGOMS_DOWNLOAD_DIR||"/tmp/hepi-note-mongo"},replSet:{count:1,storageEngine:"wiredTiger"},instanceOpts:[{launchTimeout:60000,args:["--nounixsocket","--setParameter","diagnosticDataCollectionEnabled=false"]}]});
 const connection=await mongoose.createConnection(mongo.getUri("hepi_note")).asPromise(),dailyConnection=connection.useDb("hepi_daily",{useCache:true});
 const noteProxy=proxy("/api"),dailyProxy=proxy("/api/daily"),noteStorage=cloud(),dailyStorage=cloud();
 let backend,noteBase,dailyBase,app;
 try{
  noteBase=await listen(noteProxy.server);dailyBase=await listen(dailyProxy.server);
  const config=readSharedConfig({MONGODB_URI:mongo.getUri("irrelevant"),NODE_ENV:"production",NOTE_CLIENT_ORIGIN:noteBase,DAILY_CLIENT_ORIGIN:dailyBase,CLOUDINARY_URL:""});
  assert.equal(config.noteDb,"hepi_note");assert.equal(config.dailyDb,"hepi_daily");assert.equal(connection.getClient(),dailyConnection.getClient());
  app=await createSharedApp({noteConnection:connection,dailyConnection,config,noteStorage,dailyStorage});
  backend=createServer(app);const base=await listen(backend);noteProxy.setTarget(base);dailyProxy.setTarget(base);
  const n={},d={};const note=(path,m,b)=>call(noteBase,n,path,m,b),daily=(path,m,b)=>call(dailyBase,d,path,m,b);
  const nh=await ok(note("/api/health")),dh=await ok(daily("/api/health"));assert.deepEqual(nh.body,{ok:true});assert.deepEqual(dh.body,{ok:true});
  assert.equal(nh.headers.get("access-control-allow-origin"),noteBase);assert.equal(dh.headers.get("access-control-allow-origin"),dailyBase);
  const sharedHealth=await ok(call(base,{},"/api/health","GET",undefined,dailyBase));assert.equal(sharedHealth.headers.get("access-control-allow-origin"),dailyBase);
  const rn=await ok(note("/api/auth/register","POST",{username:"same",password:"Note-user-123"}),201);
  const rd=await ok(daily("/api/auth/register","POST",{username:"same",password:"Daily-user-123"}),201);
  assert.notEqual(rn.body.user.id,rd.body.user.id);
  assert.match(rn.headers.get("set-cookie"),/^hepi_note_session=/);assert.match(rd.headers.get("set-cookie"),/^hepi_daily_session=/);
  for(const r of [rn,rd]){assert.match(r.headers.get("set-cookie"),/Path=\/api/);assert.match(r.headers.get("set-cookie"),/HttpOnly/);assert.match(r.headers.get("set-cookie"),/Secure/)}
  assert.equal(await connection.db.collection("hepi_note_users").countDocuments(),1);assert.equal(await dailyConnection.db.collection("hepi_daily_users").countDocuments(),1);
  assert.equal(await connection.db.collection("hepi_daily_users").countDocuments(),0);assert.equal(await dailyConnection.db.collection("hepi_note_users").countDocuments(),0);
  await ok(call(base,n,"/api/daily/entries","GET",undefined,dailyBase),401);
  await ok(call(base,d,"/api/notes","GET",undefined,noteBase),401);
  await ok(call(base,n,"/api/notes","GET",undefined,dailyBase),403);
  await ok(call(base,d,"/api/daily/entries","GET",undefined,noteBase),403);
  await ok(call(base,{},"/api/daily/auth/login","POST",{username:"same",password:"Note-user-123"},dailyBase),401);
  const noteDoc=(await ok(note("/api/notes","POST",{title:"Note only"}),201)).body.note;
  const diary=(await ok(daily("/api/entries","POST",{date:"2026-12-27",title:"Daily only"}),201)).body.entry;
  assert.equal((await ok(note("/api/notes"))).body.notes[0].title,"Note only");
  assert.equal((await ok(daily("/api/entries"))).body.entries[0].title,"Daily only");
  await ok(daily("/api/notes"),404);await ok(note("/api/entries"),404);
  const image={name:"p.png",mime:"image/png",data:png.toString("base64")};
  const ni=(await ok(note("/api/notes/"+noteDoc.id+"/attachments","POST",image),201)).body.note.attachments[0];
  const di=(await ok(daily("/api/entries/"+diary.id+"/attachments","POST",image),201)).body.entry.attachments[0];
  assert.match([...noteStorage.objects.keys()][0],/^hepi-note\//);assert.match([...dailyStorage.objects.keys()][0],/^hepi-daily\//);
  assert.deepEqual((await ok(note(ni.url))).body,png);assert.deepEqual((await ok(daily(di.url))).body,png);
  await ok(note(di.url),404);await ok(daily(ni.url),404);
  assert.equal((await ok(note("/api/backup"))).body.format,"hepi-note-backup");assert.equal((await ok(daily("/api/backup"))).body.format,"hepi-daily-backup");
  assert.equal((await ok(note("/api/push/config"))).body.enabled,false);await ok(daily("/api/push/config"),404);
  await ok(note("/api/auth/logout","POST"));assert.deepEqual((await ok(note("/api/auth/me"))).body,{user:null});
  assert.equal((await ok(daily("/api/auth/me"))).body.user.id,rd.body.user.id);
  console.log("PASS shared backend separate database, two rewrite hosts, distinct cookies, media/backup paths, CORS, Note-only push");
 }finally{if(app)await app.locals.pushStop();if(backend)await close(backend);if(noteBase)await close(noteProxy.server);if(dailyBase)await close(dailyProxy.server);await dailyConnection.dropDatabase();await connection.dropDatabase();await connection.close();await mongo.stop()}
});
