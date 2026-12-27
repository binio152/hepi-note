import mongoose from "mongoose";
const {Schema}=mongoose;
const objectId=Schema.Types.ObjectId;
const opts={versionKey:false};
export function createModels(connection){
 const model=(name,schema)=>connection.models[name]??connection.model(name,schema);
 const userSchema=new Schema({username:{type:String,required:true},usernameKey:{type:String,required:true,unique:true},salt:{type:String,required:true,select:false},passwordHash:{type:String,required:true,select:false},usageRevision:{type:Number,default:0},noteOrder:{type:[String],default:[]},createdAt:{type:Date,required:true}}, {...opts,collection:"hepi_note_users"});
 const sessionSchema=new Schema({tokenHash:{type:String,required:true,unique:true},ownerId:{type:objectId,required:true,index:true},createdAt:{type:Date,required:true},expiresAt:{type:Date,required:true}}, {...opts,collection:"hepi_note_sessions"});
 sessionSchema.index({expiresAt:1},{expireAfterSeconds:0});
 const pointSchema=new Schema({x:{type:Number,required:true},y:{type:Number,required:true}},{_id:false});
 const strokeSchema=new Schema({color:{type:String,required:true},width:{type:Number,required:true},opacity:{type:Number,default:1},points:{type:[pointSchema],required:true}},{_id:false});
 const itemSchema=new Schema({id:{type:String,required:true},text:{type:String,default:""},done:{type:Boolean,required:true}},{_id:false});
 const imageMetaSchema=new Schema({id:{type:String,required:true},name:{type:String,required:true},mime:{type:String,required:true},size:{type:Number,required:true}},{_id:false});
 const noteSchema=new Schema({
  ownerId:{type:objectId,required:true},kind:{type:String,enum:["text","checklist","drawing"],required:true},
  title:{type:String,default:""},content:{type:String,default:""},
  items:{type:[itemSchema],default:[]},drawing:{type:[strokeSchema],default:[]},
  attachments:{type:[imageMetaSchema],default:[]},labels:{type:[String],default:[]},
  color:{type:String,required:true},pinned:{type:Boolean,required:true},archived:{type:Boolean,required:true},
  trashedAt:{type:Date,default:null},remindAt:{type:Date,default:null},paperStyle:{type:String,enum:["plain","ruled","grid","dotted","sticky","index","kraft","spiral","torn","washi"],default:"plain"},
  createdAt:{type:Date,required:true},updatedAt:{type:Date,required:true},revision:{type:Number,required:true}
 },{...opts,collection:"hepi_note_notes"});
 noteSchema.index({ownerId:1,updatedAt:-1,_id:1});
 noteSchema.index({ownerId:1,labels:1});
 noteSchema.index({remindAt:1,archived:1,trashedAt:1});
 const labelSchema=new Schema({ownerId:{type:objectId,required:true},name:{type:String,required:true},nameKey:{type:String,required:true},usageRevision:{type:Number,default:0}}, {...opts,collection:"hepi_note_labels"});
 labelSchema.index({ownerId:1,nameKey:1},{unique:true});
 // No image bytes or base64 in MongoDB. A pending/deleting row is private
 // cleanup bookkeeping only and cannot be served through an attachment URL.
 const attachmentSchema=new Schema({
  ownerId:{type:objectId,required:true},noteId:{type:objectId,required:true},
  name:{type:String,required:true},mime:{type:String,required:true},size:{type:Number,required:true},
  publicId:{type:String,required:true,unique:true},format:{type:String,required:true},
  version:Number,status:{type:String,enum:["uploading","ready","deleting"],required:true},
  cleanupAfter:{type:Date,default:null},claim:{type:String,default:null},createdAt:{type:Date,required:true},
 },{...opts,collection:"hepi_note_attachments"});
 attachmentSchema.index({ownerId:1,noteId:1,status:1});
 attachmentSchema.index({status:1,cleanupAfter:1});
 return {User:model("HepiNoteUser",userSchema),Session:model("HepiNoteSession",sessionSchema),Note:model("HepiNoteNote",noteSchema),Label:model("HepiNoteLabel",labelSchema),Attachment:model("HepiNoteAttachment",attachmentSchema)};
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
export function labelDto(label){return {id:idString(label._id),name:label.name}}
export function noteDto(note){
 return {id:idString(note._id),title:note.title??"",content:note.content??"",kind:note.kind,
  items:(note.items??[]).map(({id,text,done})=>({id,text,done})),
  drawing:(note.drawing??[]).map(({color,width,opacity,points})=>({color,width,opacity:opacity??1,points:points.map(({x,y})=>({x,y}))})),
  attachments:(note.attachments??[]).map(({id,name,mime,size})=>({id,name,mime,size,url:"/api/attachments/"+id})),
  labels:[...(note.labels??[])],color:note.color,pinned:note.pinned,archived:note.archived,
  trashedAt:iso(note.trashedAt),remindAt:iso(note.remindAt),paperStyle:note.paperStyle??"plain",createdAt:iso(note.createdAt),updatedAt:iso(note.updatedAt),revision:note.revision};
}
