/** Explicit owner-only backup with image bytes. Import APPENDS and remaps IDs;
 * never restores credentials or references to another account's cloud assets. */
import mongoose from "mongoose";
import {HttpError,invalid,conflict,duplicate} from "./errors.js";
import {object,keys,id,entryPatch,dateOrNull,attachmentInput,MAX_ATTACHMENTS,MAX_ENTRIES,MAX_BACKUP_BYTES,MAX_IMAGE_BYTES} from "./validation.js";
import {transaction,entryDto,idString} from "./models.js";
const format="hepi-daily-backup",version=1;
const backupTooLarge=()=>{throw new HttpError(413,"backup_too_large","Bản sao lưu vượt quá 32 MB. Hãy giảm số ảnh trước khi sao lưu.")};
function sizeCheck(value){if(Buffer.byteLength(JSON.stringify(value),"utf8")>MAX_BACKUP_BYTES)backupTooLarge()}
function requiredDate(value,label){const date=dateOrNull(value,label);if(!date)invalid(label+" không hợp lệ.");return date}
function parseBackup(raw){
 const backup=keys(object(raw,"Sao lưu"),["format","version","exportedAt","entries","attachments","conflictPolicy"]);
 if(backup.format!==format||backup.version!==version)invalid("Định dạng sao lưu không tương thích.");
 requiredDate(backup.exportedAt,"Ngày sao lưu");
 if(!Array.isArray(backup.entries)||backup.entries.length>MAX_ENTRIES||
 !Array.isArray(backup.attachments)||backup.attachments.length>MAX_ENTRIES*MAX_ATTACHMENTS)invalid("Danh mục bản sao lưu không hợp lệ.");
 // Body parser bounds total bytes. These limits also apply if called directly.
 sizeCheck(backup);
 const conflictPolicy=backup.conflictPolicy??"reject";
 if(!["skip","reject"].includes(conflictPolicy))invalid("Cách xử lý ngày trùng không hợp lệ.");
 const dates=new Set();
 const entries=new Map(),expectedImages=new Map();
 for(const rawEntry of backup.entries){
  const entry=keys(object(rawEntry,"Nhật ký sao lưu"),["id","date","title","content","mood","attachments","labels","trashedAt","createdAt","updatedAt","revision"]);
  const oldId=id(entry.id);
  if(entries.has(oldId))invalid("Nhật ký sao lưu bị trùng.");
  const {id:_id,attachments,createdAt,updatedAt,revision:_revision,...values}=entry;
  const {patch}=entryPatch(values,{create:true,backup:true});
  if(dates.has(patch.date))invalid("Bản sao lưu có ngày nhật ký bị trùng.");dates.add(patch.date);
  const created=requiredDate(createdAt,"Ngày tạo"),updated=requiredDate(updatedAt,"Ngày cập nhật");
  if(!Array.isArray(attachments)||attachments.length>MAX_ATTACHMENTS)invalid("Danh sách ảnh sao lưu không hợp lệ.");
  const imageIds=[];
  for(const rawImage of attachments){
   const meta=keys(object(rawImage,"Ảnh sao lưu"),["id","name","mime","size","url"]);
   const imageId=id(meta.id);
   if(expectedImages.has(imageId)||typeof meta.name!=="string"||typeof meta.mime!=="string"||!Number.isSafeInteger(meta.size)||meta.size<1||meta.size>MAX_IMAGE_BYTES)
    invalid("Tham chiếu ảnh sao lưu không hợp lệ hoặc bị trùng.");
   expectedImages.set(imageId,{entryId:oldId,name:meta.name,mime:meta.mime,size:meta.size});
   imageIds.push(imageId);
  }
  entries.set(oldId,{patch,createdAt:created,updatedAt:updated,imageIds,newId:new mongoose.Types.ObjectId()});
 }
 const attachments=new Map();
 for(const rawImage of backup.attachments){
  const image=keys(object(rawImage,"Dữ liệu ảnh sao lưu"),["id","entryId","name","mime","size","data"]);
  const oldId=id(image.id),expected=expectedImages.get(oldId);
  if(!expected||attachments.has(oldId)||id(image.entryId)!==expected.entryId||
  image.name!==expected.name||image.mime!==expected.mime||image.size!==expected.size)invalid("Dữ liệu ảnh không khớp bản sao lưu.");
  const validated=attachmentInput({name:image.name,mime:image.mime,data:image.data});
  if(validated.size!==expected.size)invalid("Kích thước ảnh không khớp bản sao lưu.");
  attachments.set(oldId,{...validated,oldEntryId:expected.entryId});
 }
 if(attachments.size!==expectedImages.size)invalid("Bản sao lưu thiếu nội dung ảnh.");
 return {entries,attachments,conflictPolicy};
}
export function createBackup(models,connection,images,entriesService,now=()=>new Date()){
 async function exportBackup(req,res){
  const ownerId=req.dailyUser.id;
  // Take one Mongo snapshot for the entry and cloud references. External
  // downloads happen afterward; if any image disappeared we fail the export
  // rather than silently save an incomplete backup.
  const snapshot=await transaction(connection,async session=>{
   const raw=await entriesService.readRaw(ownerId,session),refs=await models.Attachment.find({ownerId,status:"ready"}).session(session).lean().exec();
   return {entries:raw,refs};
  });
  const entries=snapshot.entries.map(entryDto),byImage=new Map(snapshot.refs.map(row=>[idString(row._id),row]));
  const result={format,version,exportedAt:now().toISOString(),entries,attachments:[]};
  let estimate=Buffer.byteLength(JSON.stringify(result),"utf8");
  for(const entry of entries)for(const meta of entry.attachments){
   estimate+=Math.ceil(meta.size/3)*4+1024;
   if(estimate>MAX_BACKUP_BYTES)backupTooLarge();
  }
  for(const entry of entries)for(const meta of entry.attachments){
   const ref=byImage.get(meta.id);
   if(!ref||idString(ref.entryId)!==entry.id)throw new HttpError(409,"backup_image_missing","Không thể sao lưu đủ ảnh lúc này. Hãy thử lại.");
   const bytes=await images.read(ref);
   // Provider may have normalized metadata while retaining the original image.
   meta.size=bytes.length;
   result.attachments.push({id:meta.id,entryId:entry.id,name:meta.name,mime:meta.mime,size:bytes.length,data:bytes.toString("base64")});
  }
  sizeCheck(result);
  res.set("Content-Disposition",'attachment; filename="hepi-daily-backup.json"').json(result);
 }
 async function importBackup(req,res){
  const ownerId=req.dailyUser.id,backup=parseBackup(req.body);
  // Fully validate every entry/image first. Existing dates (including trash)
  // are never overwritten. Lock and recompute in transaction after staging.
  const before=await models.Entry.find({ownerId,date:{$in:[...backup.entries.values()].map(row=>row.patch.date)}}).select({date:1}).lean().exec();
  const occupied=new Set(before.map(row=>row.date));
  if(occupied.size&&backup.conflictPolicy==="reject")conflict("Một số ngày đã có nhật ký. Không có mục nào được thay thế.","backup_date_conflict");
  const pending=[...backup.entries].filter(([,entry])=>!occupied.has(entry.patch.date));
  const staged=[],imageMap=new Map(),candidateIds=new Set(pending.map(([id])=>id));
  const pendingImages=[...backup.attachments].filter(([,image])=>candidateIds.has(image.oldEntryId));
  if(pendingImages.length)images.required();
  if(await models.Entry.countDocuments({ownerId})+pending.length>MAX_ENTRIES)conflict("Quá giới hạn số nhật ký.","entry_limit");
  try{
   for(const [oldId,image] of pendingImages){
    const ref=await images.stage(ownerId,backup.entries.get(image.oldEntryId).newId,image);
    staged.push(ref);imageMap.set(oldId,ref);
   }
   const outcome=await transaction(connection,async session=>{
    await entriesService.lockOwner(ownerId,session);
    const existing=await models.Entry.find({ownerId,date:{$in:pending.map(([,entry])=>entry.patch.date)}}).select({date:1}).session(session).lean().exec();
    const conflicting=new Set(existing.map(row=>row.date));
    if(conflicting.size&&backup.conflictPolicy==="reject")conflict("Một số ngày đã có nhật ký. Không có mục nào được thay thế.","backup_date_conflict");
    const insert=pending.filter(([,entry])=>!conflicting.has(entry.patch.date));
    if(await models.Entry.countDocuments({ownerId}).session(session)+insert.length>MAX_ENTRIES)conflict("Quá giới hạn số nhật ký.","entry_limit");
    const selectedImages=insert.flatMap(([,entry])=>entry.imageIds.map(id=>imageMap.get(id)));
    for(const ref of selectedImages)await images.ready(ref,session);
    const rows=insert.map(([,entry])=>({
     ...entry.patch,_id:entry.newId,ownerId,
     attachments:entry.imageIds.map(id=>{const ref=imageMap.get(id);return {id:idString(ref._id),name:ref.name,mime:ref.mime,size:ref.size}}),
     createdAt:entry.createdAt,updatedAt:entry.updatedAt,revision:1,
    }));
    if(rows.length)await models.Entry.insertMany(rows,{session,ordered:true});
    const snapshot=await entriesService.readRaw(ownerId,session);
    return {imported:{entries:rows.length,attachments:selectedImages.length},skipped:backup.entries.size-rows.length,entries:snapshot.map(entryDto)};
   });
   // discard only still-uploading refs; successfully committed ready refs are
   // protected. For skip policy this cleans concurrent conflicting entries.
   await images.discard(staged);
   res.status(201).json(outcome);
  }catch(error){
   await images.discard(staged);
   if(duplicate(error))conflict("Dữ liệu thay đổi trong lúc nhập sao lưu. Hãy thử lại.","backup_conflict");
   throw error;
  }
 }
 return {exportBackup,importBackup};
}
