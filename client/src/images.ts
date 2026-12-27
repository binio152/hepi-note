export const MAX_IMAGE_BYTES=1_850_000;
const MAX_SOURCE_BYTES=20_000_000, MAX_PIXELS=60_000_000;
type ImageMime='image/jpeg'|'image/png'|'image/webp'|'image/gif'|'image/avif'|'image/heic';
/** Inspect the signature rather than trusting Android's photo-provider MIME. */
export function detectImageMime(bytes:Uint8Array):ImageMime|null{
 const ascii=(a:number,b:number)=>String.fromCharCode(...bytes.slice(a,b));
 if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return 'image/png';
 if(bytes.length>=12&&ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP')return 'image/webp';
 if(bytes.length>=6&&['GIF87a','GIF89a'].includes(ascii(0,6)))return 'image/gif';
 if(bytes.length>=16&&ascii(4,8)==='ftyp'){
  const brands=ascii(8,12)+ascii(16,Math.min(bytes.length,64));
  if(/avif|avis/.test(brands))return 'image/avif';
  if(/heic|heix|hevc|hevx|heim|heis|mif1|msf1/.test(brands))return 'image/heic';
 }
 return null;
}
function decodeImage(blob:Blob):Promise<{source:CanvasImageSource;width:number;height:number;close:()=>void}>{
 return (async()=>{
  // Object URLs from Android's photo provider can fail after the picker
  // closes. Decode a fresh, copied Blob and try both native image decoders.
  if(typeof createImageBitmap==='function')try{
   const bitmap=await createImageBitmap(blob);
   if(bitmap.width&&bitmap.height)return {source:bitmap,width:bitmap.width,height:bitmap.height,close:()=>bitmap.close()};
   bitmap.close();
  }catch{}
  const url=URL.createObjectURL(blob),image=new Image();
  try{
   await new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(()=>{image.onload=null;image.onerror=null;reject(new Error('Không đọc được ảnh.'))},15000);
    image.onload=()=>{clearTimeout(timer);resolve()};
    image.onerror=()=>{clearTimeout(timer);reject(new Error('Không đọc được ảnh.'))};
    image.src=url;
   });
   if(!image.naturalWidth||!image.naturalHeight)throw Error('Không đọc được ảnh.');
   return {source:image,width:image.naturalWidth,height:image.naturalHeight,close:()=>{image.src='';URL.revokeObjectURL(url)}};
  }catch{URL.revokeObjectURL(url);throw Error(blob.type==='image/heic'?'Trình duyệt chưa đọc được ảnh HEIC/HEIF. Hãy lưu ảnh dưới dạng JPG hoặc PNG rồi thử lại.':'Không đọc được nội dung ảnh. Hãy thử ảnh JPG/PNG khác hoặc lưu lại ảnh từ thư viện.')}
 })();
}
export async function compressImage(file:File):Promise<{name:string;mime:string;data:string}>{
 if(!file.size)throw new Error('Ảnh trống hoặc chưa tải xong từ thư viện.');
 if(file.size>MAX_SOURCE_BYTES)throw new Error('Ảnh gốc không được vượt quá 20 MB.');
 let raw:ArrayBuffer;
 try{raw=await file.arrayBuffer()}catch{throw Error('Không đọc được tệp ảnh trên thiết bị. Hãy chọn lại ảnh đã tải về máy.')}
 const mime=detectImageMime(new Uint8Array(raw));
 if(!mime)throw new Error('Không nhận ra định dạng ảnh. Hãy chọn JPG, PNG hoặc WebP hợp lệ.');
 const image=await decodeImage(new Blob([raw],{type:mime}));
 try{
  if(image.width*image.height>MAX_PIXELS)throw new Error('Ảnh có độ phân giải quá lớn.');
  let scale=Math.min(1,1600/Math.max(image.width,image.height));
  let blob:Blob|null=null;
  for(let i=0;i<6;i++){
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
   try{
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Trình duyệt không thể xử lý ảnh.');
    ctx.drawImage(image.source,0,0,canvas.width,canvas.height);
    blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',Math.max(.56,.86-i*.065)));
    if(blob&&blob.size<=MAX_IMAGE_BYTES)break;
   }finally{canvas.width=canvas.height=1}
   scale*=.74;
  }
  if(!blob||blob.size>MAX_IMAGE_BYTES)throw new Error('Không thể nén ảnh dưới 2 MB.');
  if(!['image/webp','image/png','image/jpeg'].includes(blob.type))throw Error('Trình duyệt không hỗ trợ lưu định dạng ảnh.');
  const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('Không đọc được ảnh đã nén.'));reader.readAsDataURL(blob!)});
  const ext=blob.type==='image/webp'?'webp':blob.type==='image/png'?'png':'jpg';
  return{mime:blob.type,data,name:(file.name.replace(/\.[^.]+$/,'').replace(/[\\/\u0000-\u001f\u007f]/g,'_').slice(0,85)||'anh')+'.'+ext};
 }finally{image.close()}
}
export function attachmentPath(url:string){
 try{const resolved=new URL(url,window.location.origin);return resolved.origin===window.location.origin&&resolved.pathname.startsWith('/api/attachments/')?resolved.pathname+resolved.search:undefined}catch{return undefined}
}
