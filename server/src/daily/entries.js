import {HttpError,invalid,notFound,conflict,duplicate} from "./errors.js";
import {object,keys,validId,entryPatch,calendarDate,attachmentInput,revision,MAX_ATTACHMENTS,MAX_ENTRIES} from "./validation.js";
import {transaction,entryDto,idString} from "./models.js";
const ownerOf=req=>req.dailyUser.id;
function checkId(id){if(!validId(id))notFound();}
function expectRevision(entry,expected){if(expected!==undefined&&entry.revision!==expected)conflict()}
function imageMeta(row){return {id:idString(row._id),name:row.name,mime:row.mime,size:row.size}}
export function createEntries(models,connection,images,now=()=>new Date()){
 async function lockOwner(ownerId,session){
  // Serializes per-user count limits without affecting credentials or sessions.
  const changed=await models.User.updateOne({_id:ownerId},{$inc:{usageRevision:1}},{session});
  if(changed.matchedCount!==1)throw new HttpError(401,"auth_required","Vui lòng đăng nhập.");
 }
 async function findEntry(ownerId,entryId,session){
  checkId(entryId);
  let query=models.Entry.findOne({ownerId,_id:entryId});if(session)query=query.session(session);
  const entry=await query.lean().exec();if(!entry)notFound("Không tìm thấy nhật ký.");return entry;
 }
 async function readRaw(ownerId,session){
  return models.Entry.find({ownerId}).select("-ownerId").sort({date:-1,_id:1}).session(session).lean().exec();
 }
 async function list(req,res){res.json({entries:(await readRaw(ownerOf(req),null)).map(entryDto)})}
 async function byDate(req,res){
  const date=calendarDate(req.params.date),entry=await models.Entry.findOne({ownerId:ownerOf(req),date}).lean().exec();
  res.json({entry:entry?entryDto(entry):null});
 }
 async function updateEntry(ownerId,entry,patch,session,extra={}){
  const changed=await models.Entry.findOneAndUpdate({_id:entry._id,ownerId,revision:entry.revision},
   {$set:{...patch,updatedAt:now()},$inc:{revision:1},...extra},
   {returnDocument:"after",session,runValidators:true}).lean().exec();
  if(!changed)conflict();return changed;
 }
 async function create(req,res){
  const ownerId=ownerOf(req),{patch}=entryPatch(req.body,{create:true});
  try{
   const entry=await transaction(connection,async session=>{
    await lockOwner(ownerId,session);
    if(await models.Entry.exists({ownerId,date:patch.date}).session(session))conflict("Ngày này đã có nhật ký.","date_exists");
    if(await models.Entry.countDocuments({ownerId}).session(session)>=MAX_ENTRIES)conflict("Đã đạt giới hạn số nhật ký.","entry_limit");
    const stamp=now();
    const [row]=await models.Entry.create([{...patch,ownerId,attachments:[],createdAt:stamp,updatedAt:stamp,revision:1}],{session});
    return entryDto(row);
   });
   res.status(201).json({entry});
  }catch(error){if(duplicate(error))conflict("Ngày này đã có nhật ký.","date_exists");throw error}
 }
 async function patch(req,res){
  const ownerId=ownerOf(req),entryId=req.params.id,{patch,expectedRevision}=entryPatch(req.body);
  const entry=await transaction(connection,async session=>{
   const prior=await findEntry(ownerId,entryId,session);expectRevision(prior,expectedRevision);
   return entryDto(await updateEntry(ownerId,prior,patch,session));
  });
  res.json({entry});
 }
 async function erase(req,res){
  const ownerId=ownerOf(req),entryId=req.params.id,raw=keys(object(req.body??{}),["expectedRevision"]),expectedRevision=revision(raw.expectedRevision);
  const affected=await transaction(connection,async session=>{
   const prior=await findEntry(ownerId,entryId,session);expectRevision(prior,expectedRevision);
   if(!prior.trashedAt)conflict("Chỉ có thể xóa vĩnh viễn nhật ký trong thùng rác.","entry_not_trashed");
   const ids=(await models.Attachment.find({ownerId,entryId:prior._id}).select({_id:1}).session(session).lean().exec()).map(row=>row._id);
   await images.deleting([prior._id],ownerId,session);
   const deleted=await models.Entry.deleteOne({ownerId,_id:prior._id,revision:prior.revision},{session});
   if(deleted.deletedCount!==1)conflict();
   return ids;
  });
  if(affected.length)await images.flush({ids:affected,limit:affected.length}).catch(()=>{});
  res.json({ok:true});
 }
 async function attach(req,res){
  const ownerId=ownerOf(req),entryId=req.params.id,image=attachmentInput(req.body);
  const initial=await findEntry(ownerId,entryId);expectRevision(initial,image.expectedRevision);
  if(initial.attachments.length>=MAX_ATTACHMENTS)conflict("Mỗi nhật ký tối đa 5 ảnh.","attachment_limit");
  const staged=await images.stage(ownerId,initial._id,image);
  let entry;
  try{
   entry=await transaction(connection,async session=>{
    const prior=await findEntry(ownerId,entryId,session);expectRevision(prior,image.expectedRevision);
    if(prior.attachments.length>=MAX_ATTACHMENTS)conflict("Mỗi nhật ký tối đa 5 ảnh.","attachment_limit");
    await images.ready(staged,session);
    return entryDto(await updateEntry(ownerId,prior,{},session,{$push:{attachments:imageMeta(staged)}}));
   });
  }catch(error){await images.discard([staged]);throw error}
  res.status(201).json({entry});
 }
 async function removeAttachment(req,res){
  const ownerId=ownerOf(req),entryId=req.params.id,attachmentId=req.params.attachmentId;
  checkId(attachmentId);
  const normalizedId=attachmentId.toLowerCase();
  const value=keys(object(req.body??{}),["expectedRevision"]),expectedRevision=revision(value.expectedRevision);
  const entry=await transaction(connection,async session=>{
   const prior=await findEntry(ownerId,entryId,session);expectRevision(prior,expectedRevision);
   if(!prior.attachments.some(meta=>meta.id===normalizedId))notFound("Không tìm thấy ảnh.");
   await images.deleting([prior._id],ownerId,session,normalizedId);
   return entryDto(await updateEntry(ownerId,prior,{},session,{$pull:{attachments:{id:normalizedId}}}));
  });
  await images.flush({ids:[normalizedId],limit:1}).catch(()=>{});
  res.json({entry});
 }
 async function attachment(req,res){
  const ownerId=ownerOf(req),attachmentId=req.params.id;checkId(attachmentId);
  const row=await models.Attachment.findOne({_id:attachmentId,ownerId,status:"ready"}).lean().exec();
  if(!row)notFound("Không tìm thấy ảnh.");
  const entry=await models.Entry.exists({_id:row.entryId,ownerId,"attachments.id":idString(row._id)});
  if(!entry)notFound("Không tìm thấy ảnh.");
  const bytes=await images.read(row);
  const filename=encodeURIComponent(row.name).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
  res.set({"Content-Type":row.mime,"Content-Length":String(bytes.length),"Cache-Control":"private, no-store",
    "Content-Disposition":"inline; filename*=UTF-8''"+filename,"X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"});
  res.send(bytes);
 }
 return {list,byDate,create,patch,erase,attach,removeAttachment,attachment,readRaw,lockOwner};
}
