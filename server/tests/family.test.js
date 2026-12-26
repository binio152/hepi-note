import assert from "node:assert/strict";
import {test} from "node:test";
import {performance} from "node:perf_hooks";
import mongoose from "mongoose";
import {MongoMemoryReplSet} from "mongodb-memory-server";
import {createSharedApp} from "../src/shared.js";
import {readSharedConfig} from "../src/config.js";
const timed=async f=>{const t=performance.now(),value=await f();return {value,ms:performance.now()-t}};
function stats(rows){const a=rows.map(x=>x.ms).sort((x,y)=>x-y);return {count:a.length,p50:Math.round(a[Math.floor(a.length*.5)]),p95:Math.round(a[Math.min(a.length-1,Math.ceil(a.length*.95)-1)]),max:Math.round(a.at(-1))}}
test("local family load smoke, ten independent accounts per app and indexed list queries",{timeout:180000},async()=>{
 const mongo=await MongoMemoryReplSet.create({binary:{version:"7.0.24",downloadDir:process.env.MONGOMS_DOWNLOAD_DIR||"/tmp/hepi-note-mongo"},replSet:{count:1,storageEngine:"wiredTiger"},instanceOpts:[{launchTimeout:60000,args:["--nounixsocket","--setParameter","diagnosticDataCollectionEnabled=false"]}]});
 const conn=await mongoose.createConnection(mongo.getUri("hepi_note"),{maxPoolSize:20,minPoolSize:0,maxIdleTimeMS:60000,waitQueueTimeoutMS:10000}).asPromise(),daily=conn.useDb("hepi_daily",{useCache:true});
 const config=readSharedConfig({MONGODB_URI:mongo.getUri(),NODE_ENV:"production",NOTE_CLIENT_ORIGIN:"https://note.example",DAILY_CLIENT_ORIGIN:"https://daily.example",CLOUDINARY_URL:""});
 const app=await createSharedApp({noteConnection:conn,dailyConnection:daily,config});const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
 try{
  const base="http://127.0.0.1:"+server.address().port;
  const clients=Array.from({length:20},(_,i)=>({app:i<10?"note":"daily",username:"synthetic"+(i%10)}));
  const request=async(c,path,method="GET",body,status=200)=>{
   const prefix=c.app==="note"?"/api":"/api/daily",origin=c.app==="note"?config.note.clientOrigin:config.daily.clientOrigin;
   const r=await fetch(base+prefix+path,{method,headers:{Origin:origin,...(c.cookie?{Cookie:c.cookie}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)})});
   const json=await r.json();assert.equal(r.status,status,JSON.stringify(json).slice(0,300));const cookie=r.headers.get("set-cookie");if(cookie)c.cookie=cookie.split(";")[0];return json;
  };
  const registrations=await Promise.all(clients.map(c=>timed(async()=>{c.id=(await request(c,"/auth/register","POST",{username:c.username,password:"Family-test-1234"},201)).user.id})));
  // Synthetic fixture only: seed 30 entries/account to exercise per-owner
  // index selection. User-facing concurrent writes below use the real APIs.
  const stamps=new Date(),notes=clients.filter(c=>c.app==="note"),entries=clients.filter(c=>c.app==="daily");
  await app.locals.note.models.Note.insertMany(notes.flatMap(c=>Array.from({length:30},(_,i)=>({ownerId:c.id,kind:"text",title:"Note "+i,content:"Synthetic text ".repeat(50),items:[],drawing:[],attachments:[],labels:[],color:"default",pinned:false,archived:false,trashedAt:null,remindAt:null,paperStyle:"plain",createdAt:stamps,updatedAt:new Date(stamps.getTime()-i*1000),revision:1}))));
  await app.locals.daily.models.Entry.insertMany(entries.flatMap(c=>Array.from({length:30},(_,i)=>({ownerId:c.id,date:"2026-11-"+String(i+1).padStart(2,"0"),title:"Diary "+i,content:"Synthetic diary ".repeat(50),mood:"okay",labels:[],attachments:[],trashedAt:null,createdAt:stamps,updatedAt:stamps,revision:1}))));
  const t=performance.now();
  const creates=await Promise.all(clients.map(c=>timed(async()=>{const isNote=c.app==="note",result=await request(c,isNote?"/notes":"/entries","POST",isNote?{title:c.username}: {date:"2026-12-01",title:c.username},201);c.doc=isNote?result.note:result.entry;})));
  const writes=await Promise.all(clients.map(c=>timed(async()=>{const isNote=c.app==="note",r=await request(c,(isNote?"/notes/":"/entries/")+c.doc.id,"PATCH",{title:"Edited "+c.username,expectedRevision:1});assert.equal((isNote?r.note:r.entry).revision,2)})));
  const reads=await Promise.all(clients.flatMap(c=>Array.from({length:3},()=>timed(async()=>{const isNote=c.app==="note",r=await request(c,isNote?"/notes":"/entries");const list=isNote?r.notes:r.entries;assert.equal(list.length,31);assert(list.some(d=>d.id===c.doc.id&&d.title==="Edited "+c.username));assert(!list.some(d=>d.id!==c.doc.id&&d.title.startsWith("Edited ")))}))));
  const wall=Math.round(performance.now()-t);
  const nm=app.locals.note.models.Note,dm=app.locals.daily.models.Entry;
  const ne=await nm.find({ownerId:notes[0].id}).select("-ownerId").sort({updatedAt:-1,_id:1}).lean().explain("executionStats");
  const de=await dm.find({ownerId:entries[0].id}).select("-ownerId").sort({date:-1,_id:1}).lean().explain("executionStats");
  function indexReport(explain){const plan=JSON.stringify(explain.queryPlanner.winningPlan);assert(!plan.includes('"stage":"COLLSCAN"'));assert(!plan.includes('"stage":"SORT"'));return {nReturned:explain.executionStats.nReturned,docsExamined:explain.executionStats.totalDocsExamined,keysExamined:explain.executionStats.totalKeysExamined}}
  const nPlan=indexReport(ne),dPlan=indexReport(de);assert.equal(nPlan.nReturned,31);assert.equal(dPlan.nReturned,31);assert(nPlan.docsExamined<=31&&dPlan.docsExamined<=31);
  console.log("LOCAL FAMILY SMOKE milliseconds",JSON.stringify({registrations:stats(registrations),creates:stats(creates),writes:stats(writes),reads:stats(reads),writeReadWallMs:wall,NoteIndex:nPlan,DailyIndex:dPlan}));
 }finally{await app.locals.pushStop();await new Promise(r=>server.close(r));await daily.dropDatabase();await conn.dropDatabase();await conn.close();await mongo.stop()}
});
