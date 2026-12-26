/** Explicit owner-only backup with image bytes. Import APPENDS and remaps IDs;
 * never restores credentials or references to another account's cloud assets. */
import mongoose from "mongoose";
import {HttpError,invalid,conflict,duplicate} from "./errors.js";
import {object,keys,id,labelName,notePatch,dateOrNull,attachmentInput,MAX_ATTACHMENTS,MAX_NOTES,MAX_LABELS,MAX_BACKUP_BYTES,MAX_IMAGE_BYTES} from "./validation.js";
import {transaction,noteDto,labelDto,idString} from "./models.js";
const format="hepi-note-backup",version=1;
const backupTooLarge=()=>{throw new HttpError(413,"backup_too_large","Bản sao lưu vượt quá 32 MB. Hãy giảm số ảnh trước khi sao lưu.")};
function sizeCheck(value){if(Buffer.byteLength(JSON.stringify(value),"utf8")>MAX_BACKUP_BYTES)backupTooLarge()}
function requiredDate(value,label){const date=dateOrNull(value,label);if(!date)invalid(label+" không hợp lệ.");return date}
function parseBackup(raw){
 const backup=keys(object(raw,"Sao lưu"),["format","version","exportedAt","notes","labels","attachments"]);
 if(backup.format!==format||backup.version!==version)invalid("Định dạng sao lưu không tương thích.");
 requiredDate(backup.exportedAt,"Ngày sao lưu");
 if(!Array.isArray(backup.notes)||backup.notes.length>MAX_NOTES||
 !Array.isArray(backup.labels)||backup.labels.length>MAX_LABELS||
 !Array.isArray(backup.attachments)||backup.attachments.length>MAX_NOTES*MAX_ATTACHMENTS)invalid("Danh mục bản sao lưu không hợp lệ.");
 // Body parser bounds total bytes. These limits also apply if called directly.
 sizeCheck(backup);
 const labels=new Map(),labelNames=new Set();
 for(const rawLabel of backup.labels){
  const label=keys(object(rawLabel,"Nhãn sao lưu"),["id","name"]),oldId=id(label.id),value=labelName(label.name);
  if(labels.has(oldId)||labelNames.has(value.nameKey))invalid("Nhãn sao lưu bị trùng.");
  labels.set(oldId,value);labelNames.add(value.nameKey);
 }
 const notes=new Map(),expectedImages=new Map();
 for(const rawNote of backup.notes){
  const note=keys(object(rawNote,"Ghi chú sao lưu"),["id","kind","title","content","items","drawing","attachments","labels","color","pinned","archived","trashedAt","remindAt","paperStyle","createdAt","updatedAt","revision"]);
  const oldId=id(note.id);
  if(notes.has(oldId))invalid("Ghi chú sao lưu bị trùng.");
  const {id:_id,attachments,createdAt,updatedAt,revision:_revision,...values}=note;
  const {patch}=notePatch(values,{create:true,backup:true});
  if(patch.labels.some(id=>!labels.has(id)))invalid("Bản sao lưu có nhãn không tồn tại.");
  const created=requiredDate(createdAt,"Ngày tạo"),updated=requiredDate(updatedAt,"Ngày cập nhật");
  if(!Array.isArray(attachments)||attachments.length>MAX_ATTACHMENTS)invalid("Danh sách ảnh sao lưu không hợp lệ.");
  const imageIds=[];
  for(const rawImage of attachments){
   const meta=keys(object(rawImage,"Ảnh sao lưu"),["id","name","mime","size","url"]);
   const imageId=id(meta.id);
   if(expectedImages.has(imageId)||typeof meta.name!=="string"||typeof meta.mime!=="string"||!Number.isSafeInteger(meta.size)||meta.size<1||meta.size>MAX_IMAGE_BYTES)
    invalid("Tham chiếu ảnh sao lưu không hợp lệ hoặc bị trùng.");
   expectedImages.set(imageId,{noteId:oldId,name:meta.name,mime:meta.mime,size:meta.size});
   imageIds.push(imageId);
  }
  notes.set(oldId,{patch,createdAt:created,updatedAt:updated,imageIds,newId:new mongoose.Types.ObjectId()});
 }
 const attachments=new Map();
 for(const rawImage of backup.attachments){
  const image=keys(object(rawImage,"Dữ liệu ảnh sao lưu"),["id","noteId","name","mime","size","data"]);
  const oldId=id(image.id),expected=expectedImages.get(oldId);
  if(!expected||attachments.has(oldId)||id(image.noteId)!==expected.noteId||
  image.name!==expected.name||image.mime!==expected.mime||image.size!==expected.size)invalid("Dữ liệu ảnh không khớp bản sao lưu.");
  const validated=attachmentInput({name:image.name,mime:image.mime,data:image.data});
  if(validated.size!==expected.size)invalid("Kích thước ảnh không khớp bản sao lưu.");
  attachments.set(oldId,{...validated,oldNoteId:expected.noteId});
 }
 if(attachments.size!==expectedImages.size)invalid("Bản sao lưu thiếu nội dung ảnh.");
 return {labels,notes,attachments};
}
export function createBackup(models,connection,images,notesService,now=()=>new Date()){
 async function exportBackup(req,res){
  const ownerId=req.noteUser.id;
  // Take one Mongo snapshot for the note, label and cloud references. External
  // downloads happen afterward; if any image disappeared we fail the export
  // rather than silently save an incomplete backup.
  const snapshot=await transaction(connection,async session=>{
   const raw=await notesService.readRaw(ownerId,session),refs=await models.Attachment.find({ownerId,status:"ready"}).session(session).lean().exec();
   return {...raw,refs};
  });
  const notes=snapshot.notes.map(noteDto),labels=snapshot.labels.map(labelDto),byImage=new Map(snapshot.refs.map(row=>[idString(row._id),row]));
  const result={format,version,exportedAt:now().toISOString(),notes,labels,attachments:[]};
  let estimate=Buffer.byteLength(JSON.stringify(result),"utf8");
  for(const note of notes)for(const meta of note.attachments){
   estimate+=Math.ceil(meta.size/3)*4+1024;
   if(estimate>MAX_BACKUP_BYTES)backupTooLarge();
  }
  for(const note of notes)for(const meta of note.attachments){
   const ref=byImage.get(meta.id);
   if(!ref||idString(ref.noteId)!==note.id)throw new HttpError(409,"backup_image_missing","Không thể sao lưu đủ ảnh lúc này. Hãy thử lại.");
   const bytes=await images.read(ref);
   // Provider may have normalized metadata while retaining the original image.
   meta.size=bytes.length;
   result.attachments.push({id:meta.id,noteId:note.id,name:meta.name,mime:meta.mime,size:bytes.length,data:bytes.toString("base64")});
  }
  sizeCheck(result);
  res.set("Content-Disposition",'attachment; filename="hepi-note-backup.json"').json(result);
 }
 async function importBackup(req,res){
  const ownerId=req.noteUser.id,backup=parseBackup(req.body);
  // All validation above precedes provider upload or writes.
  if(backup.attachments.size)images.required();
  if(await models.Note.countDocuments({ownerId})+backup.notes.size>MAX_NOTES)conflict("Quá giới hạn số ghi chú.","note_limit");
  const staged=[],imageMap=new Map();
  try{
   for(const [oldId,image] of backup.attachments){
    const ref=await images.stage(ownerId,backup.notes.get(image.oldNoteId).newId,image);
    staged.push(ref);imageMap.set(oldId,ref);
   }
   const outcome=await transaction(connection,async session=>{
    await notesService.lockOwner(ownerId,session);
    if(await models.Note.countDocuments({ownerId}).session(session)+backup.notes.size>MAX_NOTES)conflict("Quá giới hạn số ghi chú.","note_limit");
    const existing=await models.Label.find({ownerId}).session(session).lean().exec(),byName=new Map(existing.map(row=>[row.nameKey,row._id])),labelMap=new Map();
    let createdLabels=0;
    for(const [oldId,label] of backup.labels){
     let target=byName.get(label.nameKey);
     if(!target){
      if(existing.length+createdLabels>=MAX_LABELS)conflict("Quá giới hạn số nhãn.","label_limit");
      const [row]=await models.Label.create([{ownerId,...label}],{session});
      target=row._id;byName.set(label.nameKey,target);createdLabels++;
     }
     labelMap.set(oldId,idString(target));
    }
    await notesService.requireLabels(ownerId,[...new Set(labelMap.values())],session);
    for(const ref of staged)await images.ready(ref,session);
    const rows=[...backup.notes.values()].map(note=>({
     ...note.patch,_id:note.newId,ownerId,labels:note.patch.labels.map(id=>labelMap.get(id)),
     attachments:note.imageIds.map(id=>{const ref=imageMap.get(id);return {id:idString(ref._id),name:ref.name,mime:ref.mime,size:ref.size}}),
     createdAt:note.createdAt,updatedAt:note.updatedAt,revision:1,
    }));
    if(rows.length)await models.Note.insertMany(rows,{session,ordered:true});
    const snapshot=await notesService.readRaw(ownerId,session);
    return {imported:{notes:rows.length,labels:createdLabels,attachments:staged.length},notes:snapshot.notes.map(noteDto),labels:snapshot.labels.map(labelDto)};
   });
   res.status(201).json(outcome);
  }catch(error){
   await images.discard(staged);
   if(duplicate(error))conflict("Dữ liệu thay đổi trong lúc nhập sao lưu. Hãy thử lại.","backup_conflict");
   throw error;
  }
 }
 return {exportBackup,importBackup};
}
