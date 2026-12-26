import mongoose from "mongoose";
const {Schema}=mongoose;
const objectId=Schema.Types.ObjectId;
const opts={versionKey:false};
export function createModels(connection){
 const model=(name,schema)=>connection.models[name]??connection.model(name,schema);
 const userSchema=new Schema({username:{type:String,required:true},usernameKey:{type:String,required:true,unique:true},salt:{type:String,required:true,select:false},passwordHash:{type:String,required:true,select:false},usageRevision:{type:Number,default:0},createdAt:{type:Date,required:true}}, {...opts,collection:"hepi_daily_users"});
 const sessionSchema=new Schema({tokenHash:{type:String,required:true,unique:true},ownerId:{type:objectId,required:true,index:true},createdAt:{type:Date,required:true},expiresAt:{type:Date,required:true}}, {...opts,collection:"hepi_daily_sessions"});
 sessionSchema.index({expiresAt:1},{expireAfterSeconds:0});
 const imageMetaSchema=new Schema({id:{type:String,required:true},name:{type:String,required:true},mime:{type:String,required:true},size:{type:Number,required:true}},{_id:false});
 const entrySchema=new Schema({
  ownerId:{type:objectId,required:true},date:{type:String,required:true},
  title:{type:String,default:""},content:{type:String,default:""},mood:{type:String,enum:["none","great","good","okay","low","difficult"],default:"none"},
  attachments:{type:[imageMetaSchema],default:[]},labels:{type:[String],default:[]},trashedAt:{type:Date,default:null},
  createdAt:{type:Date,required:true},updatedAt:{type:Date,required:true},revision:{type:Number,required:true}
 },{...opts,collection:"hepi_daily_entries"});
 entrySchema.index({ownerId:1,date:1},{unique:true});
 entrySchema.index({ownerId:1,date:-1,_id:1});
 // No image bytes or base64 in MongoDB. A pending/deleting row is private
 // cleanup bookkeeping only and cannot be served through an attachment URL.
 const attachmentSchema=new Schema({
  ownerId:{type:objectId,required:true},entryId:{type:objectId,required:true},
  name:{type:String,required:true},mime:{type:String,required:true},size:{type:Number,required:true},
  publicId:{type:String,required:true,unique:true},format:{type:String,required:true},
  version:Number,status:{type:String,enum:["uploading","ready","deleting"],required:true},
  cleanupAfter:{type:Date,default:null},claim:{type:String,default:null},createdAt:{type:Date,required:true},
 },{...opts,collection:"hepi_daily_attachments"});
 attachmentSchema.index({ownerId:1,entryId:1,status:1});
 attachmentSchema.index({status:1,cleanupAfter:1});
 return {User:model("HepiDailyUser",userSchema),Session:model("HepiDailySession",sessionSchema),Entry:model("HepiDailyEntry",entrySchema),Attachment:model("HepiDailyAttachment",attachmentSchema)};
}
export async function initModels(models){await Promise.all(Object.values(models).map(async m=>{await m.init();await m.createIndexes()}));}
export async function transaction(connection,fn){
 const session=await connection.startSession();
 try{return await session.withTransaction(()=>fn(session),{readConcern:{level:"snapshot"},writeConcern:{w:"majority"}})}
 finally{await session.endSession();}
}
export const idString=value=>String(value);
const iso=value=>value==null?null:new Date(value).toISOString();
export function userDto(user){return {id:idString(user._id),username:user.username}}
export function entryDto(entry){
 return {id:idString(entry._id),date:entry.date,title:entry.title??"",content:entry.content??"",mood:entry.mood??"none",
  attachments:(entry.attachments??[]).map(({id,name,mime,size})=>({id,name,mime,size,url:"/api/attachments/"+id})),
  labels:[...(entry.labels??[])],trashedAt:iso(entry.trashedAt),createdAt:iso(entry.createdAt),updatedAt:iso(entry.updatedAt),revision:entry.revision};
}
