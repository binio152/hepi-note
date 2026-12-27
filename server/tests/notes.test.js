import assert from "node:assert/strict";
import {test} from "node:test";
import mongoose from "mongoose";
import {MongoMemoryReplSet} from "mongodb-memory-server";
import {createApp} from "../src/app.js";
import {NOTE_COLORS,PAPER_STYLES,MAX_IMAGE_BYTES} from "../src/validation.js";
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
test("Hepi Note full API: real Mongo, owner isolation, private cloud mock, revision conflicts, paper styles, backup and cleanup", {timeout:240_000}, async()=>{
 const mongo=await MongoMemoryReplSet.create({binary:{version:"7.0.24",downloadDir:process.env.MONGOMS_DOWNLOAD_DIR||"/tmp/hepi-note-mongo"},replSet:{count:1,storageEngine:"wiredTiger"},instanceOpts:[{launchTimeout:60_000,args:["--nounixsocket","--setParameter","diagnosticDataCollectionEnabled=false"]}]});
 const conn=await mongoose.createConnection(mongo.getUri("hepi_note_synthetic")).asPromise();
 const fake=fakeCloud(),clients={A:{},B:{},C:{}};let nowMs=Date.now();
 let main,disabled;
 try{
  const app=await createApp({connection:conn,config,storage:fake,now:()=>new Date(nowMs)}),models=app.locals.models;
  main=await listen(app);
  const request=requester(main.base),a=clients.A,b=clients.B,c=clients.C;
  const post=(c,path,body,opts)=>request(c,path,"POST",body,opts),patch=(c,path,body)=>request(c,path,"PATCH",body),del=(c,path,body)=>request(c,path,"DELETE",body);
  const load=async c=>(await expectReq(request(c,"/notes"))).body;
  assert.deepEqual((await expectReq(request({},"/health"))).body,{ok:true});
  assert.deepEqual((await expectReq(request({},"/auth/me"))).body,{user:null});
  await expectReq(request({},"/notes"),401);
  await expectReq(post({},"/auth/register",{username:"no_origin",password:pw},{noOrigin:true}),403);
  await expectReq(post({},"/auth/register",{username:"bad_origin",password:pw},{origin:"https://evil.example"}),403);
  await expectReq(post({},"/auth/register",{username:"short",password:"123"}),400);
  const ra=await expectReq(post(a,"/auth/register",{username:"NoteA",password:pw}),201);
  const rb=await expectReq(post(b,"/auth/register",{username:"NoteB",password:pw}),201);
  await expectReq(post(c,"/auth/register",{username:"NoteC",password:pw}),201);
  a.id=ra.body.user.id;b.id=rb.body.user.id;
  assert.deepEqual(Object.keys(ra.body.user).sort(),["id","username"]);
  assert(ra.headers.get("set-cookie").includes("HttpOnly"));assert(ra.headers.get("set-cookie").includes("SameSite=Lax"));assert(ra.headers.get("set-cookie").includes("Path=/api"));
  const session=await models.Session.findOne({ownerId:a.id}).lean();
  assert.match(session.tokenHash,/^[0-9a-f]{64}$/);assert(!a.cookie.includes(session.tokenHash));
  const user=await models.User.findById(a.id).select("+salt +passwordHash").lean();
  assert.match(user.salt,/^[0-9a-f]{64}$/);assert.match(user.passwordHash,/^[0-9a-f]{128}$/);assert(!JSON.stringify(user).includes(pw));
  assert.deepEqual((await expectReq(request(a,"/auth/me"))).body.user,ra.body.user);
  await expectReq(post({},"/auth/login",{username:"NoteA",password:"wrong"}),401);
  await expectReq(post({},"/auth/register",{username:"notea",password:pw}),409);
  // Exact label scope and normalized uniqueness.
  const la=(await expectReq(post(a,"/labels",{name:"  Công việc  "}),201)).body.label;
  const lb=(await expectReq(post(b,"/labels",{name:"công việc"}),201)).body.label;
  await expectReq(post(a,"/labels",{name:"CÔNG VIỆC"}),409);
  await expectReq(patch(b,"/labels/"+la.id,{name:"stolen"}),404);
  await expectReq(del(b,"/labels/"+la.id),404);
  const stamp=new Date(nowMs+3600000).toISOString();
  const created=await expectReq(post(a,"/notes",{kind:"text",title:"First note",content:"Hello",labels:[la.id],color:"rose",paperStyle:"sticky",pinned:true,remindAt:stamp}),201);
  let n=created.body.note;
  assert.equal(n.revision,1);assert.equal(n.paperStyle,"sticky");assert.equal(n.remindAt,stamp);
  assert.deepEqual(n.labels,[la.id]);assert.equal((await load(b)).notes.length,0);
  await expectReq(patch(b,"/notes/"+n.id,{title:"stolen"}),404);
  await expectReq(del(b,"/notes/"+n.id),404);
  await expectReq(post(b,"/notes",{kind:"text",labels:[la.id]}),400);
  await expectReq(patch(a,"/notes/"+n.id,{labels:[lb.id]}),400);
  await expectReq(patch(a,"/notes/"+n.id,{ownerId:b.id}),400);
  await expectReq(patch(a,"/notes/"+n.id,{timer:{durationSeconds:60}}),400);
  const thread=n.revision;
  n=(await expectReq(patch(a,"/notes/"+n.id,{title:"Edited",expectedRevision:thread}))).body.note;
  assert.equal(n.revision,thread+1);assert.equal(n.content,"Hello");
  await expectReq(patch(a,"/notes/"+n.id,{title:"old tab",expectedRevision:thread}),409);
  const race=await Promise.all([patch(a,"/notes/"+n.id,{title:"tab1",expectedRevision:n.revision}),patch(a,"/notes/"+n.id,{title:"tab2",expectedRevision:n.revision})]);
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);n=race.find(r=>r.status===200).body.note;
  for(const paperStyle of PAPER_STYLES){
   n=(await expectReq(patch(a,"/notes/"+n.id,{paperStyle,expectedRevision:n.revision}))).body.note;
   assert.equal(n.paperStyle,paperStyle);
  }
  for(const color of NOTE_COLORS){
   n=(await expectReq(patch(a,"/notes/"+n.id,{color,expectedRevision:n.revision}))).body.note;
   assert.equal(n.color,color);
  }
  await expectReq(patch(a,"/notes/"+n.id,{paperStyle:"url(evil)"}),400);
  await expectReq(patch(a,"/notes/"+n.id,{remindAt:"2026-02-31T12:00:00Z"}),400);
  // Checklist and handwriting geometry, including empty composer fields.
  let list=(await expectReq(post(a,"/notes",{kind:"checklist",title:"Tasks",items:[{id:"i1",text:"",done:false},{id:"i2",text:"Buy",done:true}]}),201)).body.note;
  assert.equal(list.paperStyle,"plain");assert.equal(list.items[0].text,"");
  list=(await expectReq(patch(a,"/notes/"+list.id,{items:[{id:"i1",text:"Write",done:true}],expectedRevision:list.revision}))).body.note;
  assert(list.items[0].done);
  const stroke={color:"#ffaa00",width:12,opacity:.38,points:[{x:0,y:0},{x:1,y:1}]};
  let drawing=(await expectReq(post(a,"/notes",{kind:"drawing",title:"Sketch",drawing:[stroke,{color:"#333",width:2,points:[{x:.5,y:.5}]}],paperStyle:"dotted"}),201)).body.note;
  assert.equal(drawing.drawing[0].opacity,.38);assert.equal(drawing.drawing[1].opacity,1);
  await expectReq(patch(a,"/notes/"+drawing.id,{drawing:[{...stroke,opacity:0}]}),400);
  await expectReq(patch(a,"/notes/"+drawing.id,{drawing:[{...stroke,color:"url(evil)"}]}),400);
  await expectReq(patch(a,"/notes/"+drawing.id,{drawing:[{...stroke,points:[{x:1.1,y:.5}]}]}),400);
  // Drag reorder uses a per-user layout order and preserves note content/revision.
  const beforeOrder=(await load(a)).notes.filter(n=>!n.archived&&!n.trashedAt).map(n=>n.id);
  const rearranged=await expectReq(post(a,"/notes/order",{sourceId:drawing.id,targetId:list.id}));
  assert.equal(rearranged.body.order.indexOf(drawing.id),beforeOrder.indexOf(list.id));
  assert.deepEqual((await load(a)).order,rearranged.body.order);
  const unchanged=(await load(a)).notes.find(x=>x.id===drawing.id);
  assert.equal(unchanged.revision,drawing.revision);assert.equal(unchanged.updatedAt,drawing.updatedAt);
  await expectReq(post(b,"/notes/order",{sourceId:drawing.id,targetId:list.id}),404);
  await expectReq(post(a,"/notes/order",{sourceId:drawing.id,targetId:n.id}),400);
  await expectReq(post(a,"/notes/order",{sourceId:drawing.id,targetId:drawing.id}),400);
  assert.equal((await load(b)).order,undefined);
  // Archive/trash/restore without losing note; permanent delete not active.
  list=(await expectReq(patch(a,"/notes/"+list.id,{archived:true,expectedRevision:list.revision}))).body.note;
  assert(list.archived);
  list=(await expectReq(patch(a,"/notes/"+list.id,{trashedAt:new Date(nowMs).toISOString(),expectedRevision:list.revision}))).body.note;
  assert(list.trashedAt);
  list=(await expectReq(patch(a,"/notes/"+list.id,{trashedAt:null,expectedRevision:list.revision}))).body.note;
  assert.equal(list.trashedAt,null);assert(list.archived);
  await expectReq(del(a,"/notes/"+list.id),409);
  list=(await expectReq(patch(a,"/notes/"+list.id,{trashedAt:new Date(nowMs).toISOString()}))).body.note;
  await expectReq(del(a,"/notes/"+list.id));assert(!(await load(a)).notes.some(x=>x.id===list.id));
  // Bad image bytes are rejected before any provider upload.
  const oldUploads=fake.uploadCount;
  await expectReq(post(a,"/notes/"+n.id+"/attachments",{...image,data:"broken"}),400);
  await expectReq(post(a,"/notes/"+n.id+"/attachments",{...image,mime:"image/jpeg"}),400);
  await expectReq(post(a,"/notes/"+n.id+"/attachments",{...image,mime:"image/svg+xml"}),400);
  await expectReq(post(a,"/notes/"+n.id+"/attachments",{...image,data:Buffer.alloc(MAX_IMAGE_BYTES+1).toString("base64")}),413);
  assert.equal(fake.uploadCount,oldUploads);
  await expectReq(post(b,"/notes/"+n.id+"/attachments",image),404);
  n=(await expectReq(post(a,"/notes/"+n.id+"/attachments",{...image,expectedRevision:n.revision}),201)).body.note;
  const attachment=n.attachments[0],asset=await models.Attachment.findById(attachment.id).lean();
  assert.equal(asset.status,"ready");assert(fake.objects.has(asset.publicId));assert(!Object.hasOwn(asset,"data")&&!Object.hasOwn(asset,"bytes"));
  assert.deepEqual(Object.keys(attachment).sort(),["id","mime","name","size","url"]);
  assert.equal(attachment.url,"/api/attachments/"+attachment.id);
  await expectReq(request({},"/attachments/"+attachment.id),401);
  await expectReq(request(b,"/attachments/"+attachment.id),404);
  const raw=await expectReq(request(a,"/attachments/"+attachment.id));assert.deepEqual(raw.body,png);assert.equal(raw.headers.get("content-type"),"image/png");assert(raw.headers.get("cache-control").includes("no-store"));
  // One note holds no more than five images even under competing uploads.
  for(let i=0;i<3;i++)n=(await expectReq(post(a,"/notes/"+n.id+"/attachments",{...image,name:"extra"+i+".png"}),201)).body.note;
  const two=await Promise.all([post(a,"/notes/"+n.id+"/attachments",image),post(a,"/notes/"+n.id+"/attachments",image)]);
  assert.deepEqual(two.map(x=>x.status).sort(),[201,409]);n=(await load(a)).notes.find(x=>x.id===n.id);
  assert.equal(n.attachments.length,5);assert.equal(fake.objects.size,5);
  await expectReq(post(a,"/notes/"+n.id+"/attachments",image),409);
  await expectReq(del(b,"/notes/"+n.id+"/attachments/"+attachment.id),404);
  n=(await expectReq(del(a,"/notes/"+n.id+"/attachments/"+attachment.id,{expectedRevision:n.revision}))).body.note;
  await expectReq(request(a,"/attachments/"+attachment.id),404);
  assert(!fake.objects.has(asset.publicId));
  // Remote delete failure is durable and cannot expose the image.
  const failed=n.attachments[0],failedRef=await models.Attachment.findById(failed.id).lean();
  fake.failRemove=1;
  n=(await expectReq(del(a,"/notes/"+n.id+"/attachments/"+failed.id))).body.note;
  assert.equal((await models.Attachment.findById(failed.id).lean()).status,"deleting");
  await expectReq(request(a,"/attachments/"+failed.id),404);
  nowMs+=6*60*1000;await app.locals.imageCleanup();assert(!fake.objects.has(failedRef.publicId));
  assert.equal(await models.Attachment.findById(failed.id),null);
  // Uncertain upload leaves private pending cleanup, never a note attachment.
  fake.failUpload=1;const beforeFailure=(await load(a)).notes.find(x=>x.id===n.id);
  await expectReq(post(a,"/notes/"+n.id+"/attachments",image),502);
  assert.deepEqual((await load(a)).notes.find(x=>x.id===n.id),beforeFailure);
  assert.equal(await models.Attachment.countDocuments({ownerId:a.id,status:"deleting"}),1);
  nowMs+=3*60*1000;await app.locals.imageCleanup();assert.equal(await models.Attachment.countDocuments({ownerId:a.id,status:"deleting"}),0);
  // Every paper style is preserved in an actual backup round trip.
  for(const paperStyle of PAPER_STYLES)await expectReq(post(a,"/notes",{kind:"text",title:"Paper "+paperStyle,paperStyle}),201);
  const exported=(await expectReq(request(a,"/backup"))).body;
  assert.equal(exported.format,"hepi-note-backup");assert.equal(exported.version,1);
  assert(exported.attachments.every(x=>Buffer.from(x.data,"base64").equals(png)));
  assert(!/passwordHash|tokenHash|publicId|api_secret/.test(JSON.stringify(exported)));
  const priorB=await load(b),beforeImportUploads=fake.uploadCount;
  const missing={...exported,attachments:exported.attachments.slice(1)};
  await expectReq(post(b,"/backup/import",missing),400);assert.equal(fake.uploadCount,beforeImportUploads);assert.deepEqual(await load(b),priorB);
  const imported=(await expectReq(post(b,"/backup/import",exported),201)).body;
  assert.equal(imported.imported.notes,exported.notes.length);assert.equal(imported.imported.labels,0);
  assert.deepEqual(imported.labels,[lb]);assert(imported.imported.attachments>0);
  const importedNote=imported.notes.find(x=>x.title===n.title);assert(importedNote&&importedNote.id!==n.id);assert.deepEqual(importedNote.labels,[lb.id]);
  assert(importedNote.attachments.every(x=>!n.attachments.some(y=>y.id===x.id)));
  assert.equal(importedNote.paperStyle,n.paperStyle);assert.equal(importedNote.remindAt,n.remindAt);
  for(const paperStyle of PAPER_STYLES)assert(imported.notes.some(x=>x.title==="Paper "+paperStyle&&x.paperStyle===paperStyle));
  for(const img of importedNote.attachments)assert.deepEqual((await expectReq(request(b,"/attachments/"+img.id))).body,png);
  await expectReq(request(a,"/attachments/"+importedNote.attachments[0].id),404);
  // Label deletion updates note membership + revision. Foreign labels untouched.
  n=(await load(a)).notes.find(x=>x.id===n.id);
  await expectReq(del(a,"/labels/"+la.id));
  const removedLabel=(await load(a)).notes.find(x=>x.id===n.id);
  assert.deepEqual(removedLabel.labels,[]);assert.equal(removedLabel.revision,n.revision+1);
  assert.equal((await load(b)).labels.length,1);
  // Permanent trashed note deletion revokes and removes every remaining cloud ref.
  const refs=await models.Attachment.find({ownerId:a.id,noteId:n.id}).lean();
  await expectReq(patch(a,"/notes/"+n.id,{trashedAt:new Date(nowMs).toISOString()}));
  await expectReq(del(a,"/notes/"+n.id));
  assert.equal(await models.Attachment.countDocuments({ownerId:a.id,noteId:n.id}),0);
  assert(refs.every(ref=>!fake.objects.has(ref.publicId)));
  // Unconfigured Cloudinary does not block text, drawing, or text-only backup.
  disabled=await listen(await createApp({connection:conn,config,storage:null,now:()=>new Date(nowMs)}));
  const noCloud=requester(disabled.base);
  const cn=(await expectReq(noCloud(c,"/notes","POST",{kind:"text",title:"No cloud"}),201)).body.note;
  const unavailable=await expectReq(noCloud(c,"/notes/"+cn.id+"/attachments","POST",image),503);assert.equal(unavailable.body.error.code,"cloudinary_not_configured");
  const textBackup=(await expectReq(noCloud(c,"/backup"))).body;assert.equal(textBackup.attachments.length,0);
  await expectReq(noCloud(b,"/backup/import","POST",exported),503);
  await expectReq(noCloud(b,"/attachments/"+importedNote.attachments[0].id),503);
  // Real expiry and logout without storing plaintext session tokens.
  await models.Session.updateOne({ownerId:a.id},{$set:{expiresAt:new Date(nowMs-1)}});
  assert.deepEqual((await expectReq(request(a,"/auth/me"))).body,{user:null});
  await expectReq(request(a,"/notes"),401);
  await expectReq(post(b,"/auth/logout"));
  assert.deepEqual((await expectReq(request(b,"/auth/me"))).body,{user:null});
  const logged=await expectReq(post(a,"/auth/login",{username:"notea",password:pw}));assert.equal(logged.body.user.id,a.id);
  assert((await load(a)).notes.length>0);
  console.log("PASS real Mongo auth, owner isolation, CAS, ten paper styles, 9 colors, checklist, drawing opacity, archive/trash/restore, private Cloudinary mock, upload races, cleanup retry, backup images and no-config behavior");
 }finally{
  if(disabled)await close(disabled.server);
  if(main)await close(main.server);
  await conn.dropDatabase();await conn.close();await mongo.stop();
 }
});
