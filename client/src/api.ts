import type {User,Note,NotePatch,NoteInput,Label,NotePayload} from './model.ts';
export class ApiError extends Error {
 status:number;code:string;
 constructor(status:number,code:string,message:string){super(message);this.name='ApiError';this.status=status;this.code=code}
}
export async function api<T>(path:string,options:RequestInit={}):Promise<T>{
 const headers=new Headers(options.headers);
 headers.set('Accept','application/json');
 if(options.body!==undefined)headers.set('Content-Type','application/json');
 let response:Response;
 try{response=await fetch('/api'+path,{...options,credentials:'include',cache:'no-store',redirect:'error',headers})}
 catch {throw new ApiError(0,'network','Không thể kết nối. Kiểm tra mạng và thử lại.')}
 let data:any;
 if(response.status!==204){try{data=await response.json()}catch{throw new ApiError(response.status,'invalid_response','Máy chủ trả về dữ liệu không hợp lệ.')}}
 if(!response.ok){
  const code=data?.error?.code??data?.code??'request_failed';
  const message:Record<number,string>={400:'Dữ liệu chưa hợp lệ. Kiểm tra lại.',401:'Phiên đăng nhập đã hết hạn.',403:'Bạn không có quyền thực hiện thao tác này.',404:'Không tìm thấy ghi chú.',409:'Ghi chú đã thay đổi ở một nơi khác.',413:'Tệp ảnh quá lớn.',429:'Bạn thao tác quá nhanh. Hãy thử lại sau.',500:'Máy chủ đang gặp sự cố. Hãy thử lại.'};
  const byCode:Record<string,string>={cloudinary_not_configured:'Chưa cấu hình Cloudinary. Ghi chú vẫn được giữ.',backup_too_large:'Bản sao lưu vượt quá 32 MB.',revision_conflict:'Ghi chú đã thay đổi ở một nơi khác.',note_limit:'Đã đạt giới hạn ghi chú.',invalid_credentials:'Tên đăng nhập hoặc mật khẩu không đúng.'};
  throw new ApiError(response.status,code,byCode[code]??message[response.status]??'Không thể thực hiện thao tác. Hãy thử lại.');
 }
 return data as T;
}
const body=(value:unknown)=>JSON.stringify(value);
const part=encodeURIComponent;
export const noteApi={
 reorder:(sourceId:string,targetId:string)=>api<{order:string[]}>('/notes/order',{method:'POST',body:JSON.stringify({sourceId,targetId})}),
 me:()=>api<{user:User|null}>('/auth/me'),
 auth:(mode:'register'|'login',username:string,password:string)=>api<{user:User}>('/auth/'+mode,{method:'POST',body:body({username,password})}),
 logout:()=>api<void>('/auth/logout',{method:'POST'}),
 load:()=>api<NotePayload>('/notes'),
 create:(input:NoteInput)=>api<{note:Note}>('/notes',{method:'POST',body:body(input)}),
 update:(id:string,patch:NotePatch,revision:number)=>api<{note:Note}>('/notes/'+part(id),{method:'PATCH',body:body({...patch,expectedRevision:revision})}),
 remove:(id:string)=>api<void>('/notes/'+part(id),{method:'DELETE'}),
 createLabel:(name:string)=>api<{label:Label}>('/labels',{method:'POST',body:body({name})}),
 updateLabel:(id:string,name:string)=>api<{label:Label}>('/labels/'+part(id),{method:'PATCH',body:body({name})}),
 deleteLabel:(id:string)=>api<void>('/labels/'+part(id),{method:'DELETE'}),
 attach:(id:string,attachment:{name:string;mime:string;data:string})=>api<{note:Note}>('/notes/'+part(id)+'/attachments',{method:'POST',body:body(attachment)}),
 detach:(id:string,attachmentId:string)=>api<{note:Note}>('/notes/'+part(id)+'/attachments/'+part(attachmentId),{method:'DELETE'}),
};
export type NoteApi=Pick<typeof noteApi,'load'|'update'>;
