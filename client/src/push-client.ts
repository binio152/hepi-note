/** Optional notification permission and subscription, requested only from
 * an explicit Settings gesture. No account data is persisted by this helper. */
import {api,ApiError} from './api.ts';
export type PushStatus={available:boolean;enabled:boolean;message:string};
type PushConfig={enabled:boolean;publicKey:string|null};
const OFF='Nhận lời nhắc trên thiết bị này khi trình duyệt cho phép.';
const ON='Đã bật thông báo cho thiết bị này.';
const UNSUPPORTED='Thiết bị hoặc trình duyệt chưa hỗ trợ thông báo đẩy.';
const UNCONFIGURED='Máy chủ chưa bật thông báo đẩy.';
const DENIED='Thông báo đang bị chặn. Bạn có thể cho phép trong cài đặt trình duyệt.';
const status=(available:boolean,enabled:boolean,message:string):PushStatus=>({available,enabled,message});
let knownConfig:PushConfig|null=null;
function supported(){
 return typeof window!=='undefined'&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
}
async function config(){
 const result=await api<PushConfig>('/push/config');knownConfig=result;return result;
}
async function registration(){
 const reg=await navigator.serviceWorker.getRegistration('/');
 // Do not replace or unsubscribe an unrelated registration.
 const worker=reg?.active??reg?.waiting??reg?.installing;
 return worker&&new URL(worker.scriptURL).pathname==='/sw.js'?reg:null;
}
function keyBytes(base64url:string):Uint8Array<ArrayBuffer>{
 const normalized=base64url.replace(/-/g,'+').replace(/_/g,'/');
 const binary=atob(normalized+'='.repeat((4-normalized.length%4)%4));
 return Uint8Array.from(binary,char=>char.charCodeAt(0));
}
function sameKey(sub:PushSubscription,key:Uint8Array<ArrayBuffer>){
 const old=sub.options.applicationServerKey;
 if(!old)return false;
 const bytes=new Uint8Array(old);
 return bytes.length===key.length&&bytes.every((value,index)=>value===key[index]);
}
const sendSubscription=(sub:PushSubscription)=>api<{registered:boolean}>('/push/subscribe',{method:'POST',body:JSON.stringify(sub.toJSON())});
const unregister=(sub:PushSubscription)=>api<{registered:boolean}>('/push/unsubscribe',{method:'POST',body:JSON.stringify({endpoint:sub.endpoint}),signal:AbortSignal.timeout(3000)});
export async function getPushStatus():Promise<PushStatus>{
 if(!supported())return status(false,false,UNSUPPORTED);
 try{
  const result=await config();
  if(!result.enabled||!result.publicKey)return status(false,false,UNCONFIGURED);
  if(Notification.permission==='denied')return status(false,false,DENIED);
  const reg=await registration(),sub=await reg?.pushManager.getSubscription();
  if(!sub||Notification.permission!=='granted'||!sameKey(sub,keyBytes(result.publicKey)))return status(true,false,OFF);
  const {registered}=await api<{registered:boolean}>('/push/status',{method:'POST',body:JSON.stringify({endpoint:sub.endpoint})});
  return registered?status(true,true,ON):status(true,false,OFF);
 }catch{return status(false,false,'Không kiểm tra được thông báo. Vui lòng thử lại khi có mạng.')}
}
export async function enablePush():Promise<PushStatus>{
 if(!supported())return status(false,false,UNSUPPORTED);
 if(Notification.permission==='denied')return status(false,false,DENIED);
 try{
  // Settings invokes this handler directly after getPushStatus; the normal
  // path calls requestPermission before its first await, preserving gesture.
  const result=knownConfig??await config();
  if(!result.enabled||!result.publicKey)return status(false,false,UNCONFIGURED);
  const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
  if(permission!=='granted')return status(permission!=='denied',false,permission==='denied'?DENIED:'Bạn chưa cho phép thông báo.');
  const existing=await navigator.serviceWorker.getRegistration('/');
  if(existing&&!await registration())return status(false,false,'Không thể dùng thông báo do trình xử lý nền không tương thích.');
  const reg=await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
  // ready yields the active registration after first SW activation.
  const ready=await navigator.serviceWorker.ready;
  if(ready.scope!==reg.scope)return status(false,false,'Không thể bật trình xử lý thông báo.');
  const key=keyBytes(result.publicKey);
  let sub=await ready.pushManager.getSubscription();
  if(sub&&!sameKey(sub,key)){await sub.unsubscribe();sub=null}
  sub??=await ready.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
  try{await sendSubscription(sub)}
  catch(error){
   // Account switched or VAPID keys changed. A fresh browser endpoint avoids
   // transferring another account's server-side device subscription.
   if(!(error instanceof ApiError)||!['push_device_in_use','push_subscription_changed'].includes(error.code))throw error;
   await sub.unsubscribe();
   sub=await ready.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
   await sendSubscription(sub);
  }
  return status(true,true,ON);
 }catch(error){
  if(error instanceof ApiError&&error.code==='push_device_limit')return status(true,false,'Đã đạt giới hạn thiết bị nhận thông báo.');
  return status(true,false,'Chưa bật được thông báo. Kiểm tra mạng và thử lại.');
 }
}
export async function disablePush():Promise<PushStatus>{
 if(!supported())return status(false,false,UNSUPPORTED);
 let localDisabled=true,serverDisabled=false;
 try{
  const reg=await registration(),sub=await reg?.pushManager.getSubscription();
  if(sub){
   try{await unregister(sub);serverDisabled=true}catch{}
   try{await sub.unsubscribe();localDisabled=!(await reg?.pushManager.getSubscription())}catch{localDisabled=false}
  }else{serverDisabled=true}
 }catch{localDisabled=false}
 if(!localDisabled&&!serverDisabled)return status(true,true,'Chưa tắt được thông báo. Hãy thử lại.');
 if(!localDisabled)return status(true,false,'Đã ngừng gửi lời nhắc. Có thể tắt quyền thông báo trong cài đặt trình duyệt.');
 return status(Notification.permission!=='denied',false,Notification.permission==='denied'?DENIED:'Đã tắt thông báo trên thiết bị này.');
}
export async function disablePushOnLogout():Promise<void>{
 // Server logout also deletes this session's registrations, even if this
 // best-effort network request fails. No permission requests on logout.
 knownConfig=null;try{await disablePush()}catch{}
}
