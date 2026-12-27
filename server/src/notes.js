import {HttpError,invalid,notFound,conflict,duplicate} from "./errors.js";
import {object,keys,validId,notePatch,labelName,attachmentInput,revision,MAX_ATTACHMENTS,MAX_NOTES,MAX_LABELS} from "./validation.js";
import {transaction,noteDto,labelDto,idString} from "./models.js";
const ownerOf=req=>req.noteUser.id;
function checkId(id){if(!validId(id))notFound();}
function expectRevision(note,expected){if(expected!==undefined&&note.revision!==expected)conflict()}
function imageMeta(row){return {id:idString(row._id),name:row.name,mime:row.mime,size:row.size}}
export function createNotes(models,connection,images,now=()=>new Date()){
 async function lockOwner(ownerId,session){
  // Serializes per-user count limits without affecting credentials or sessions.
  const changed=await models.User.updateOne({_id:ownerId},{$inc:{usageRevision:1}},{session});
  if(changed.matchedCount!==1)throw new HttpError(401,"auth_required","Vui lòng đăng nhập.");
 }
 async function requireLabels(ownerId,ids,session){
  if(!ids.length)return;
  // Touch labels transactionally so concurrent deletion/assignment cannot
  // produce dangling references. IDs are scoped to the authenticated owner.
  const changed=await models.Label.updateMany({ownerId,_id:{$in:ids}},{$inc:{usageRevision:1}},{session});
  if(changed.matchedCount!==ids.length)invalid("Nhãn không tồn tại hoặc không thuộc tài khoản này.");
 }
 async function findNote(ownerId,noteId,session){
  checkId(noteId);
  let query=models.Note.findOne({ownerId,_id:noteId});if(session)query=query.session(session);
  const note=await query.lean().exec();if(!note)notFound("Không tìm thấy ghi chú.");return note;
 }
 async function findLabel(ownerId,labelId,session){
  checkId(labelId);
  const label=await models.Label.findOne({ownerId,_id:labelId}).session(session).lean().exec();
  if(!label)notFound("Không tìm thấy nhãn.");return label;
 }
 async function readRaw(ownerId,session){
  const notes=await models.Note.find({ownerId}).select("-ownerId").sort({updatedAt:-1,_id:1}).session(session).lean().exec();
  const labels=await models.Label.find({ownerId}).select({name:1}).sort({nameKey:1}).session(session).lean().exec();
  return {notes,labels};
 }
 async function readSnapshot(ownerId){
  return transaction(connection,async session=>{
   const {notes,labels}=await readRaw(ownerId,session);
   const user=await models.User.findById(ownerId).select({noteOrder:1}).session(session).lean();
   const existing=new Set(notes.map(n=>idString(n._id)));
   const order=[...new Set((user?.noteOrder??[]).filter(id=>existing.has(id)))];
   return {notes:notes.map(noteDto),labels:labels.map(labelDto),...(order.length?{order}:{})};
  });
 }
 async function updateNote(ownerId,note,patch,session,extra={}){
  const changed=await models.Note.findOneAndUpdate({_id:note._id,ownerId,revision:note.revision},
   {$set:{...patch,updatedAt:now()},$inc:{revision:1},...extra},
   {returnDocument:"after",session,runValidators:true}).lean().exec();
  if(!changed)conflict();return changed;
 }
 async function list(req,res){res.json(await readSnapshot(ownerOf(req)))}
 /** Move one owned note to another card's grid position. No note content,
  * timestamps, revision or pinned state are changed by layout operations. */
 async function reorder(req,res){
  const ownerId=ownerOf(req),body=keys(object(req.body),["sourceId","targetId"]);
  if(!validId(body.sourceId)||!validId(body.targetId)||body.sourceId.toLowerCase()===body.targetId.toLowerCase())invalid("Vị trí ghi chú không hợp lệ.");
  const sourceId=body.sourceId.toLowerCase(),targetId=body.targetId.toLowerCase();
  const order=await transaction(connection,async session=>{
   await lockOwner(ownerId,session);
   const rows=await models.Note.find({ownerId,archived:false,trashedAt:null}).select({_id:1,pinned:1}).sort({updatedAt:-1,_id:1}).session(session).lean();
   const known=new Map(rows.map(n=>[idString(n._id),n]));
   const source=known.get(sourceId),target=known.get(targetId);
   if(!source||!target)notFound("Không tìm thấy ghi chú để sắp xếp.");
   if(source.pinned!==target.pinned)invalid("Chỉ sắp xếp trong cùng nhóm ghim hoặc ghi chú khác.");
   const user=await models.User.findById(ownerId).select({noteOrder:1}).session(session).lean();
   const existing=[...new Set((user?.noteOrder??[]).filter(id=>known.has(id)))],ranked=new Set(existing);
   const next=[...rows.map(n=>idString(n._id)).filter(id=>!ranked.has(id)),...existing];
   const from=next.indexOf(sourceId),to=next.indexOf(targetId);
   if(from<0||to<0)invalid("Vị trí ghi chú không còn hợp lệ.");
   next.splice(from,1);next.splice(to,0,sourceId);
   await models.User.updateOne({_id:ownerId},{$set:{noteOrder:next}},{session});
   return next;
  });
  res.json({order});
 }

 async function create(req,res){
  const ownerId=ownerOf(req),{patch}=notePatch(req.body,{create:true});
  const note=await transaction(connection,async session=>{
   await lockOwner(ownerId,session);
   if(await models.Note.countDocuments({ownerId}).session(session)>=MAX_NOTES)throw new HttpError(409,"note_limit","Đã đạt giới hạn số ghi chú.");
   await requireLabels(ownerId,patch.labels,session);
   const stamp=now();
   const [row]=await models.Note.create([{...patch,ownerId,attachments:[],createdAt:stamp,updatedAt:stamp,revision:1}],{session});
   return noteDto(row);
  });
  res.status(201).json({note});
 }
 async function patch(req,res){
  const ownerId=ownerOf(req),noteId=req.params.id,{patch,expectedRevision}=notePatch(req.body);
  const note=await transaction(connection,async session=>{
   const prior=await findNote(ownerId,noteId,session);expectRevision(prior,expectedRevision);
   if(patch.labels)await requireLabels(ownerId,patch.labels,session);
   return noteDto(await updateNote(ownerId,prior,patch,session));
  });
  res.json({note});
 }
 async function erase(req,res){
  const ownerId=ownerOf(req),noteId=req.params.id,raw=keys(object(req.body??{}),["expectedRevision"]),expectedRevision=revision(raw.expectedRevision);
  const affected=await transaction(connection,async session=>{
   const prior=await findNote(ownerId,noteId,session);expectRevision(prior,expectedRevision);
   if(!prior.trashedAt)conflict("Chỉ có thể xóa vĩnh viễn ghi chú trong thùng rác.","note_not_trashed");
   const ids=(await models.Attachment.find({ownerId,noteId:prior._id}).select({_id:1}).session(session).lean().exec()).map(row=>row._id);
   await images.deleting([prior._id],ownerId,session);
   const deleted=await models.Note.deleteOne({ownerId,_id:prior._id,revision:prior.revision},{session});
   if(deleted.deletedCount!==1)conflict();
   return ids;
  });
  if(affected.length)await images.flush({ids:affected,limit:affected.length}).catch(()=>{});
  res.json({ok:true});
 }
 async function createLabel(req,res){
  const ownerId=ownerOf(req),value=keys(object(req.body),["name"]),label=labelName(value.name);
  try{
   const created=await transaction(connection,async session=>{
    await lockOwner(ownerId,session);
    if(await models.Label.countDocuments({ownerId}).session(session)>=MAX_LABELS)throw new HttpError(409,"label_limit","Đã đạt giới hạn số nhãn.");
    const [row]=await models.Label.create([{ownerId,...label}],{session});return labelDto(row);
   });
   res.status(201).json({label:created});
  }catch(error){if(duplicate(error))conflict("Nhãn này đã tồn tại.","label_exists");throw error}
 }
 async function renameLabel(req,res){
  const ownerId=ownerOf(req),labelId=req.params.id,value=keys(object(req.body),["name"]),label=labelName(value.name);
  try{
   const renamed=await transaction(connection,async session=>{
    const prior=await findLabel(ownerId,labelId,session);
    const next=await models.Label.findOneAndUpdate({_id:prior._id,ownerId},{$set:label,$inc:{usageRevision:1}},{returnDocument:"after",session}).lean().exec();
    if(!next)notFound("Không tìm thấy nhãn.");return labelDto(next);
   });
   res.json({label:renamed});
  }catch(error){if(duplicate(error))conflict("Nhãn này đã tồn tại.","label_exists");throw error}
 }
 async function deleteLabel(req,res){
  const ownerId=ownerOf(req),labelId=req.params.id;
  await transaction(connection,async session=>{
   const prior=await findLabel(ownerId,labelId,session),id=idString(prior._id);
   await models.Label.deleteOne({_id:prior._id,ownerId},{session});
   // Update note revision as well, so autosave refuses to overwrite newer
   // label membership from a stale tab.
   await models.Note.updateMany({ownerId,labels:id},{$pull:{labels:id},$set:{updatedAt:now()},$inc:{revision:1}},{session});
  });
  res.json({ok:true});
 }
 async function attach(req,res){
  const ownerId=ownerOf(req),noteId=req.params.id,image=attachmentInput(req.body);
  const initial=await findNote(ownerId,noteId);expectRevision(initial,image.expectedRevision);
  if(initial.attachments.length>=MAX_ATTACHMENTS)conflict("Mỗi ghi chú tối đa 5 ảnh.","attachment_limit");
  const staged=await images.stage(ownerId,initial._id,image);
  let note;
  try{
   note=await transaction(connection,async session=>{
    const prior=await findNote(ownerId,noteId,session);expectRevision(prior,image.expectedRevision);
    if(prior.attachments.length>=MAX_ATTACHMENTS)conflict("Mỗi ghi chú tối đa 5 ảnh.","attachment_limit");
    await images.ready(staged,session);
    return noteDto(await updateNote(ownerId,prior,{},session,{$push:{attachments:imageMeta(staged)}}));
   });
  }catch(error){await images.discard([staged]);throw error}
  res.status(201).json({note});
 }
 async function removeAttachment(req,res){
  const ownerId=ownerOf(req),noteId=req.params.id,attachmentId=req.params.attachmentId;
  checkId(attachmentId);
  const normalizedId=attachmentId.toLowerCase();
  const value=keys(object(req.body??{}),["expectedRevision"]),expectedRevision=revision(value.expectedRevision);
  const note=await transaction(connection,async session=>{
   const prior=await findNote(ownerId,noteId,session);expectRevision(prior,expectedRevision);
   if(!prior.attachments.some(meta=>meta.id===normalizedId))notFound("Không tìm thấy ảnh.");
   await images.deleting([prior._id],ownerId,session,normalizedId);
   return noteDto(await updateNote(ownerId,prior,{},session,{$pull:{attachments:{id:normalizedId}}}));
  });
  await images.flush({ids:[normalizedId],limit:1}).catch(()=>{});
  res.json({note});
 }
 async function attachment(req,res){
  const ownerId=ownerOf(req),attachmentId=req.params.id;checkId(attachmentId);
  const row=await models.Attachment.findOne({_id:attachmentId,ownerId,status:"ready"}).lean().exec();
  if(!row)notFound("Không tìm thấy ảnh.");
  const note=await models.Note.exists({_id:row.noteId,ownerId,"attachments.id":idString(row._id)});
  if(!note)notFound("Không tìm thấy ảnh.");
  const bytes=await images.read(row);
  const filename=encodeURIComponent(row.name).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
  res.set({"Content-Type":row.mime,"Content-Length":String(bytes.length),"Cache-Control":"private, no-store",
    "Content-Disposition":"inline; filename*=UTF-8''"+filename,"X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"});
  res.send(bytes);
 }
 return {list,reorder,create,patch,erase,createLabel,renameLabel,deleteLabel,attach,removeAttachment,attachment,readSnapshot,readRaw,lockOwner,requireLabels};
}
