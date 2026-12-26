export const MAX_IMAGE_BYTES=1_850_000;
export async function compressImage(file:File):Promise<{name:string;mime:string;data:string}>{
 if(!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type))throw new Error('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.');
 if(file.size>20_000_000)throw new Error('Ảnh gốc không được vượt quá 20 MB.');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=url;await image.decode();
  if(!image.naturalWidth||!image.naturalHeight)throw new Error('Không đọc được ảnh.');
  if(image.naturalWidth*image.naturalHeight>60_000_000)throw new Error('Ảnh có độ phân giải quá lớn.');
  let scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
  let blob:Blob|null=null;
  for(let i=0;i<6;i++){
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
   const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Trình duyệt không thể xử lý ảnh.');
   ctx.drawImage(image,0,0,canvas.width,canvas.height);
   blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',Math.max(.56,.86-i*.065)));
   if(blob&&blob.size<=MAX_IMAGE_BYTES)break;
   scale*=.74;
  }
  if(!blob||blob.size>MAX_IMAGE_BYTES)throw new Error('Không thể nén ảnh dưới 2 MB.');
  const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob!)});
  const ext=blob.type==='image/webp'?'webp':blob.type==='image/png'?'png':'jpg';
  return{mime:blob.type,data,name:(file.name.replace(/\.[^.]+$/,'').slice(0,85)||'anh')+'.'+ext};
 }finally{URL.revokeObjectURL(url)}
}
export function attachmentPath(url:string){
 try{const resolved=new URL(url,window.location.origin);return resolved.origin===window.location.origin&&resolved.pathname.startsWith('/api/attachments/')?resolved.pathname+resolved.search:undefined}catch{return undefined}
}
