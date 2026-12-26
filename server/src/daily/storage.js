/** Cloudinary-only byte storage. Mongo holds references and cleanup state.
 * All provider calls happen server-side, never during a Mongo callback retry. */
import cloudinary from "cloudinary";
import {randomUUID} from "node:crypto";
import mongoose from "mongoose";
import {HttpError} from "./errors.js";
import {imageMagic,MAX_IMAGE_BYTES} from "./validation.js";
const FORMAT_BY_MIME={"image/png":"png","image/jpeg":"jpg","image/webp":"webp","image/gif":"gif"};
const configuredError=()=>new HttpError(503,"cloudinary_not_configured","Chưa cấu hình Cloudinary. Ghi chú vẫn có thể sử dụng bình thường.");
const providerError=()=>new HttpError(502,"image_storage_error","Không thể xử lý ảnh lúc này. Vui lòng thử lại.");
export function cloudinaryStorage(url){
 if(!url)return null;
 let parsed;try{parsed=new URL(url)}catch{throw Error("CLOUDINARY_URL không hợp lệ.")}
 if(parsed.protocol!=="cloudinary:"||!parsed.username||!parsed.password||! /^[a-z0-9_-]+$/i.test(parsed.hostname)||!["","/"].includes(parsed.pathname))
  throw Error("CLOUDINARY_URL không hợp lệ.");
 let apiKey,apiSecret;
 try{apiKey=decodeURIComponent(parsed.username);apiSecret=decodeURIComponent(parsed.password)}catch{throw Error("CLOUDINARY_URL không hợp lệ.")}
 const config={cloud_name:parsed.hostname,api_key:apiKey,api_secret:apiSecret,secure:true,resource_type:"image"};
 const sdk=cloudinary.v2;
 const privateOptions={...config,type:"authenticated"};
 async function upload({publicId,bytes,mime}){
  // Validated data is streamed from memory, not a user-controlled file path or URL.
  let result;
  try{
   result=await new Promise((resolve,reject)=>{
    const stream=sdk.uploader.upload_stream({...privateOptions,public_id:publicId,overwrite:false,timeout:15_000},(error,response)=>error?reject(error):resolve(response));
    stream.once("error",reject);stream.end(bytes);
   });
  }catch{throw providerError()}
  const formats=mime==="image/jpeg"?["jpg","jpeg"]:[FORMAT_BY_MIME[mime]];
  if(!result||result.public_id!==publicId||result.type!=="authenticated"||result.resource_type!=="image"||
    !formats.includes(result.format)||!Number.isSafeInteger(result.bytes)||result.bytes<1||result.bytes>MAX_IMAGE_BYTES){
   // If the provider did not honor authenticated delivery, immediately attempt
   // deletion of *our generated ID* (never an arbitrary returned asset).
   if(result?.public_id===publicId&&["upload","private","authenticated"].includes(result.type))
    await sdk.uploader.destroy(publicId,{...config,type:result.type,invalidate:true,timeout:15_000}).catch(()=>{});
   throw providerError();
  }
  return {publicId,format:result.format,size:result.bytes,...(Number.isSafeInteger(result.version)?{version:result.version}:{})};
 }
 async function read(ref){
  try{
   // SDK-signed time-limited ORIGINAL download; signed URL never reaches FE.
   const signed=sdk.utils.private_download_url(ref.publicId,ref.format,{...privateOptions,expires_at:Math.floor(Date.now()/1000)+60,attachment:false});
   const signedUrl=new URL(signed);
   if(signedUrl.protocol!=="https:")throw Error("Non-HTTPS provider URL");
   const response=await fetch(signedUrl,{signal:AbortSignal.timeout(15_000)});
   if(!response.ok||!response.body||Number(response.headers.get("content-length")||0)>MAX_IMAGE_BYTES)throw Error("Provider download failed");
   const reader=response.body.getReader(),buffers=[];let size=0;
   try{
    for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_IMAGE_BYTES)throw Error("Image too large");buffers.push(Buffer.from(value));}
   }finally{await reader.cancel().catch(()=>{})}
   const bytes=Buffer.concat(buffers);
   if(!imageMagic(bytes,ref.mime))throw Error("Provider returned invalid image bytes");
   return bytes;
  }catch{throw providerError()}
 }
 async function remove(ref){
  try{
   const answer=await sdk.uploader.destroy(ref.publicId,{...privateOptions,invalidate:true,timeout:15_000});
   if(!["ok","not found"].includes(answer?.result))throw Error("Provider delete failed");
  }catch{throw providerError()}
 }
 return {upload,read,remove};
}

/** Durable private cleanup queue. A crash between upload and Mongo commit
 * leaves an uploading reference; a deleted note leaves deleting references.
 * Neither state permits delivery. Stale pending rows are retried periodically.
 */
export function createImageService(models,storage,now=()=>new Date()){
 function required(){if(!storage)throw configuredError();return storage}
 const publicIdFor=id=>"hepi-daily/"+id+"-"+randomUUID();
 async function stage(ownerId,entryId,image,attachmentId=new mongoose.Types.ObjectId()){
  const target=required(),stamp=now();
  const row={_id:attachmentId,ownerId,entryId,name:image.name,mime:image.mime,size:image.size,
   publicId:publicIdFor(attachmentId),format:FORMAT_BY_MIME[image.mime],
   status:"uploading",cleanupAfter:new Date(stamp.getTime()+30*60*1000),createdAt:stamp};
  await models.Attachment.create(row); // only references, never image bytes
  try{
   const ref=await target.upload({publicId:row.publicId,bytes:image.bytes,mime:image.mime});
   if(!ref||ref.publicId!==row.publicId||!ref.format)throw providerError();
   return {...row,format:ref.format,version:ref.version,size:Number.isSafeInteger(ref.size)&&ref.size>0&&ref.size<=MAX_IMAGE_BYTES?ref.size:row.size};
  }catch{
   // Provider timeouts are uncertain. Leave a grace period before cleanup, so
   // a late authenticated upload can be removed by retry after it settles.
   await models.Attachment.updateOne({_id:row._id,status:"uploading"},{$set:{status:"deleting",cleanupAfter:new Date(now().getTime()+2*60*1000)}}).catch(()=>{});
   throw providerError();
  }
 }
 async function ready(row,session){
  const update=await models.Attachment.updateOne({_id:row._id,ownerId:row.ownerId,entryId:row.entryId,status:"uploading"},{$set:{format:row.format,size:row.size,...(row.version===undefined?{}:{version:row.version}),status:"ready",cleanupAfter:null,claim:null}},{session});
  if(update.modifiedCount!==1)throw providerError();
 }
 async function deleting(entryIds,ownerId,session,attachmentId){
  const target={ownerId,entryId:{$in:entryIds},...(attachmentId?{_id:attachmentId}:{})};
  await models.Attachment.updateMany({...target,status:"ready"},{$set:{status:"deleting",cleanupAfter:now(),claim:null}},{session});
  // An upload may still be in flight while its note is deleted. Give it
  // time to settle before destroy, rather than delete a not-yet-created asset.
  await models.Attachment.updateMany({...target,status:"uploading"},{$set:{status:"deleting",cleanupAfter:new Date(now().getTime()+2*60*1000),claim:null}},{session});
 }
 async function flush({ids,limit=20}={}){
  if(!storage)return;
  const due={status:{$in:["deleting","uploading"]},cleanupAfter:{$lte:now()},...(ids?.length?{_id:{$in:ids}}:{})};
  const rows=await models.Attachment.find(due).select({_id:1}).limit(limit).lean().exec();
  for(const {_id} of rows){
   const claim=randomUUID(),retryAt=new Date(now().getTime()+5*60*1000);
   // Claiming is atomic across concurrent requests/instances. A crashed
   // cleanup worker leaves a time-limited claim and can be retried later.
   const row=await models.Attachment.findOneAndUpdate({...due,_id},{$set:{status:"deleting",cleanupAfter:retryAt,claim}},{returnDocument:"after"}).lean().exec();
   if(!row)continue;
   try{await storage.remove(row);await models.Attachment.deleteOne({_id,status:"deleting",claim});}
   catch{console.warn("Hepi Daily: private image cleanup will retry");}
  }
 }
 async function discard(rows){
  if(!rows.length)return;
  const ids=rows.map(row=>row._id);
  // Only uncommitted uploads are removed. Do not delete a ready object if the
  // transaction actually committed despite an uncertain transport error.
  await models.Attachment.updateMany({_id:{$in:ids},status:"uploading"},{$set:{status:"deleting",cleanupAfter:now(),claim:null}}).catch(()=>{});
  await flush({ids,limit:ids.length}).catch(()=>{});
 }
 async function read(ref){
  const target=required();
  try{
   const bytes=await target.read(ref);
   if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX_IMAGE_BYTES||!imageMagic(bytes,ref.mime))throw providerError();
   return bytes;
  }catch(error){if(error instanceof HttpError)throw error;throw providerError()}
 }
 return {required,stage,ready,deleting,discard,flush,read,configured:!!storage};
}
