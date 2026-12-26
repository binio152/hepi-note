import {invalid,HttpError} from "./errors.js";
export const NOTE_KINDS=["text","checklist","drawing"];
export const NOTE_COLORS=["default","rose","peach","yellow","mint","sky","lavender","sand","gray"];
export const PAPER_STYLES=["plain","ruled","grid","dotted","sticky","index","kraft","spiral","torn","washi"];
export const IMAGE_MIMES=["image/png","image/jpeg","image/webp","image/gif"];
export const MAX_IMAGE_BYTES=2*1024*1024;
export const MAX_ATTACHMENTS=5;
export const MAX_NOTES=2000;
export const MAX_LABELS=100;
export const MAX_BACKUP_BYTES=32*1024*1024;
export const own=(value,key)=>Object.hasOwn(value,key);
export function object(value,label="Dữ liệu"){
 if(!value||typeof value!=="object"||Array.isArray(value))invalid(label+" không hợp lệ.");
 return value;
}
export function keys(value,allowed){if(Object.keys(value).some(k=>!allowed.includes(k)))invalid("Có trường dữ liệu không được hỗ trợ.");return value}
export function text(value,max,label,trim=false){
 if(typeof value!=="string"||value.length>max||/[\u0000\u000b\u000c]/u.test(value))invalid(label+" không hợp lệ.");
 return trim?value.trim():value;
}
export function bool(value,label){if(typeof value!=="boolean")invalid(label+" không hợp lệ.");return value}
export function finite(value,min,max,label){if(typeof value!=="number"||!Number.isFinite(value)||value<min||value>max)invalid(label+" không hợp lệ.");return value}
export function oneOf(value,allowed,label){if(!allowed.includes(value))invalid(label+" không hợp lệ.");return value}
export function id(value,label="ID"){if(typeof value!=="string"||! /^[0-9a-f]{24}$/i.test(value))invalid(label+" không hợp lệ.");return value.toLowerCase()}
export const validId=value=>typeof value==="string"&&/^[0-9a-f]{24}$/i.test(value);
export function revision(value){
 if(value===undefined)return undefined;
 if(!Number.isSafeInteger(value)||value<1)invalid("Phiên bản ghi chú không hợp lệ.");
 return value;
}
export function dateOrNull(value,label){
 if(value===null)return null;
 if(typeof value!=="string"||value.length>40||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value))invalid(label+" không hợp lệ.");
 const result=new Date(value);if(!Number.isFinite(result.getTime()))invalid(label+" không hợp lệ.");
 // Reject normalized invalid calendar dates (for example February 31).
 const normalized=value.includes(".")?value.replace(/\.(\d{1,3})Z$/,(_,ms)=>"."+ms.padEnd(3,"0")+"Z"):value.replace(/Z$/,".000Z");
 if(result.toISOString()!==normalized)invalid(label+" không hợp lệ.");
 return result;
}
export function username(value){
 const name=text(value,80,"Tên đăng nhập",true).normalize("NFKC");
 if(!/^[\p{L}\p{N}][\p{L}\p{N}_.-]{1,39}$/u.test(name))invalid("Tên đăng nhập cần 2–40 ký tự chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.");
 return {name,key:name.toLowerCase()};
}
export function password(value,register=false){
 if(typeof value!=="string"||value.length< (register?8:1)||value.length>128||Buffer.byteLength(value,"utf8")>512)
  invalid(register?"Mật khẩu cần từ 8 đến 128 ký tự.":"Mật khẩu không hợp lệ.");
 return value;
}
export function labelName(value){
 const name=text(value,60,"Tên nhãn",true).normalize("NFKC");
 if(!name||name.length>60||/[\u0000-\u001f\u007f]/u.test(name))invalid("Tên nhãn không hợp lệ.");
 return {name,nameKey:name.replace(/\s+/g," ").toLowerCase()};
}
function items(value){
 if(!Array.isArray(value)||value.length>300)invalid("Danh sách việc tối đa 300 mục.");
 const seen=new Set();
 return value.map(raw=>{
  const item=keys(object(raw,"Mục việc"),["id","text","done"]);
  const itemId=text(item.id,128,"ID mục việc");
  if(!itemId.trim()||/[\u0000-\u001f\u007f]/u.test(itemId)||seen.has(itemId))invalid("ID mục việc không hợp lệ hoặc bị trùng.");
  seen.add(itemId);
  return {id:itemId,text:text(item.text,2000,"Nội dung mục việc"),done:bool(item.done,"Trạng thái mục việc")};
 });
}
function drawing(value){
 if(!Array.isArray(value)||value.length>500)invalid("Hình vẽ tối đa 500 nét.");
 let total=0;
 return value.map(raw=>{
  const stroke=keys(object(raw,"Nét vẽ"),["color","width","points","opacity"]);
  const color=stroke.color;
  if(typeof color!=="string"||!/^#(?:[a-f0-9]{3}|[a-f0-9]{4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(color))invalid("Màu nét vẽ không hợp lệ.");
  if(!Array.isArray(stroke.points)||!stroke.points.length||stroke.points.length>5000||(total+=stroke.points.length)>20_000)invalid("Hình vẽ vượt quá giới hạn 20.000 điểm.");
  return {color,width:finite(stroke.width,.1,64,"Độ rộng nét"),opacity:stroke.opacity===undefined?1:finite(stroke.opacity,.05,1,"Độ trong suốt"),points:stroke.points.map(rawPoint=>{
   const point=keys(object(rawPoint,"Điểm vẽ"),["x","y"]);
   return {x:finite(point.x,0,1,"Tọa độ x"),y:finite(point.y,0,1,"Tọa độ y")};
  })};
 });
}
function labels(value){
 if(!Array.isArray(value)||value.length>MAX_LABELS)invalid("Danh sách nhãn không hợp lệ.");
 const list=value.map(raw=>id(raw,"ID nhãn"));
 if(new Set(list).size!==list.length)invalid("Nhãn bị trùng.");
 return list;
}
const editable=["kind","title","content","items","drawing","labels","color","pinned","archived","trashedAt","remindAt","paperStyle"];
export function notePatch(raw,{create=false,backup=false}={}){
 const value=keys(object(raw,"Ghi chú"),backup?editable:create?editable.filter(k=>k!=="archived"&&k!=="trashedAt"):[...editable,"expectedRevision"]);
 const result=create?{kind:"text",title:"",content:"",items:[],drawing:[],labels:[],color:"default",pinned:false,archived:false,trashedAt:null,remindAt:null,paperStyle:"plain"}:{};
 if(own(value,"kind"))result.kind=oneOf(value.kind,NOTE_KINDS,"Loại ghi chú");
 if(own(value,"title"))result.title=text(value.title,200,"Tiêu đề");
 if(own(value,"content"))result.content=text(value.content,100_000,"Nội dung");
 if(own(value,"items"))result.items=items(value.items);
 if(own(value,"drawing"))result.drawing=drawing(value.drawing);
 if(own(value,"labels"))result.labels=labels(value.labels);
 if(own(value,"color"))result.color=oneOf(value.color,NOTE_COLORS,"Màu ghi chú");
 if(own(value,"pinned"))result.pinned=bool(value.pinned,"Ghim");
 if(own(value,"archived"))result.archived=bool(value.archived,"Lưu trữ");
 if(own(value,"trashedAt"))result.trashedAt=dateOrNull(value.trashedAt,"Ngày đưa vào thùng rác");
 if(own(value,"remindAt"))result.remindAt=dateOrNull(value.remindAt,"Ngày nhắc");
 if(own(value,"paperStyle"))result.paperStyle=oneOf(value.paperStyle,PAPER_STYLES,"Kiểu giấy");
 return {patch:result,expectedRevision:revision(value.expectedRevision)};
}
export function imageMagic(bytes,mime){
 if(!Buffer.isBuffer(bytes))return false;
 if(mime==="image/png")return bytes.length>=8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 if(mime==="image/jpeg")return bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(mime==="image/gif")return bytes.length>=6&&["GIF87a","GIF89a"].includes(bytes.toString("ascii",0,6));
 if(mime==="image/webp")return bytes.length>=12&&bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP";
 return false;
}
export function attachmentInput(raw){
 const value=keys(object(raw,"Hình ảnh"),["name","mime","data","expectedRevision"]);
 const name=text(value.name,180,"Tên ảnh",true);
 if(!name||/[\u0000-\u001f\u007f\\/]/u.test(name))invalid("Tên ảnh không hợp lệ.");
 const mime=oneOf(value.mime,IMAGE_MIMES,"Định dạng ảnh");
 const data=value.data;
 // Reject data: URLs, malformed base64 and oversized payloads before decoding.
 if(typeof data!=="string")invalid("Dữ liệu ảnh base64 không hợp lệ.");
 if(data.length>Math.ceil(MAX_IMAGE_BYTES/3)*4)throw new HttpError(413,"image_too_large","Ảnh tối đa 2 MB.");
 if(!data.length||data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))invalid("Dữ liệu ảnh base64 không hợp lệ.");
 const bytes=Buffer.from(data,"base64");
 if(!bytes.length||bytes.length>MAX_IMAGE_BYTES)throw new HttpError(413,"image_too_large","Ảnh tối đa 2 MB.");
 if(bytes.toString("base64")!==data||!imageMagic(bytes,mime))invalid("Nội dung ảnh không khớp định dạng JPG, PNG, WEBP hoặc GIF.");
 return {name,mime,bytes,size:bytes.length,expectedRevision:revision(value.expectedRevision)};
}
