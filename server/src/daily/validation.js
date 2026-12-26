import {invalid,HttpError} from "./errors.js";
export const MOODS=["none","great","good","okay","low","difficult"];
export const IMAGE_MIMES=["image/png","image/jpeg","image/webp","image/gif"];
export const MAX_IMAGE_BYTES=2*1024*1024;
export const MAX_ATTACHMENTS=5;
export const MAX_ENTRIES=5000;
export const MAX_LABELS=10;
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
 if(!Number.isSafeInteger(value)||value<1)invalid("Phiên bản nhật ký không hợp lệ.");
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
// Calendar date is a literal local day, never converted to/from UTC.
export function calendarDate(value){
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))invalid("Ngày nhật ký cần theo định dạng YYYY-MM-DD.");
 const [year,month,day]=value.split("-").map(Number);
 const leap=year%4===0&&(year%100!==0||year%400===0);
 const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
 if(year<1||month<1||month>12||day<1||day>days[month-1])invalid("Ngày nhật ký không hợp lệ.");
 return value;
}
function labels(value){
 if(!Array.isArray(value)||value.length>MAX_LABELS)invalid("Tối đa 10 nhãn.");
 const seen=new Set();
 return value.map(raw=>{
  const label=text(raw,60,"Nhãn",true).normalize("NFKC");
  const key=label.toLowerCase();
  if(!label||label.length>60||/[\u0000-\u001f\u007f]/u.test(label)||seen.has(key))invalid("Nhãn không hợp lệ hoặc bị trùng.");
  seen.add(key);return label;
 });
}
const editable=["title","content","mood","labels","trashedAt"];
export function entryPatch(raw,{create=false,backup=false}={}){
 const value=keys(object(raw,"Nhật ký"),backup?["date",...editable]:create?["date",...editable.filter(k=>k!=="trashedAt")]:[...editable,"expectedRevision"]);
 const result=create?{date:calendarDate(value.date),title:"",content:"",mood:"none",labels:[],trashedAt:null}:{};
 if(own(value,"title"))result.title=text(value.title,200,"Tiêu đề");
 if(own(value,"content"))result.content=text(value.content,100_000,"Nội dung");
 if(own(value,"mood"))result.mood=oneOf(value.mood,MOODS,"Tâm trạng");
 if(own(value,"labels"))result.labels=labels(value.labels);
 if(own(value,"trashedAt"))result.trashedAt=dateOrNull(value.trashedAt,"Ngày đưa vào thùng rác");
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
