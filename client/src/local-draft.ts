import {colors,emptyNote,newId,paperStyles,type Note,type NoteInput,type NoteKind,type NotePatch} from './model.ts';

export type LocalDraft={input:NoteInput;pendingItem:string};
type DraftStorage=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
const key=(owner:string)=>'hepi-note-draft-v1:'+encodeURIComponent(owner);
const kinds:NoteKind[]=['text','checklist','drawing'];
const isObject=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const string=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length<=max;
const numeric=(value:unknown,min:number,max:number):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
const ownedFields=['title','content','kind','items','drawing','labels','color','paperStyle','pinned','remindAt'] as const;
export const makeDraft=(kind:NoteKind='text',label?:string):LocalDraft=>({input:{...emptyNote(kind),labels:label?[label]:[]},pendingItem:''});
export function hasDraftContent(draft:LocalDraft|null):boolean{
 if(!draft)return false;
 const {input,pendingItem}=draft;
 return !!(input.title.trim()||input.content.trim()||pendingItem.trim()||input.items.some(item=>item.text.trim())||input.drawing.length||input.remindAt);
}
export function patchDraft(draft:LocalDraft,patch:NotePatch):LocalDraft{
 const input={...draft.input};
 for(const field of ownedFields)if(Object.hasOwn(patch,field))Object.assign(input,{[field]:patch[field]});
 return {...draft,input};
}
export function noteForDraft(draft:LocalDraft):Note{
 return {...draft.input,id:'local-draft',attachments:[],archived:false,trashedAt:null,createdAt:'',updatedAt:'',revision:0};
}
export function prepareDraft(draft:LocalDraft,availableLabels:readonly string[]):NoteInput{
 const input={...draft.input,labels:draft.input.labels.filter(id=>availableLabels.includes(id))};
 if(draft.pendingItem.trim()){
  if(input.items.length>=300)throw Error('Danh sách đã có 300 mục. Xóa bớt một mục trước khi lưu.');
  input.items=[...input.items,{id:newId(),text:draft.pendingItem.trim(),done:false}];
 }
 return input;
}
/** Storage data is untrusted. Rebuild only known fields; never restore attachments or server state. */
function parseDraft(raw:string,owner:string):LocalDraft|null{
 try{
  if(raw.length>4_000_000)return null;
  const value:unknown=JSON.parse(raw);
  if(!isObject(value)||value.version!==1||value.owner!==owner||!isObject(value.input)||!string(value.pendingItem,2000))return null;
  const input=value.input;
  if(!string(input.title,200)||!string(input.content,100_000)||!kinds.includes(input.kind as NoteKind)||
    !colors.includes(input.color as typeof colors[number])||!paperStyles.includes(input.paperStyle as typeof paperStyles[number])||
    typeof input.pinned!=='boolean'||(input.remindAt!==null&&(!string(input.remindAt,40)||!Number.isFinite(Date.parse(input.remindAt)))))return null;
  if(!Array.isArray(input.items)||input.items.length>300||!input.items.every(item=>isObject(item)&&string(item.id,128)&&!!item.id.trim()&&string(item.text,2000)&&typeof item.done==='boolean')||
     new Set(input.items.map(item=>item.id)).size!==input.items.length)return null;
  let total=0;
  if(!Array.isArray(input.drawing)||input.drawing.length>500||!input.drawing.every(stroke=>isObject(stroke)&&typeof stroke.color==='string'&&/^#(?:[a-f0-9]{3}|[a-f0-9]{4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(stroke.color)&&numeric(stroke.width,.1,64)&&
      (stroke.opacity===undefined||numeric(stroke.opacity,.05,1))&&Array.isArray(stroke.points)&&stroke.points.length>0&&stroke.points.length<=5000&&
      (total+=stroke.points.length)<=20_000&&stroke.points.every(point=>isObject(point)&&numeric(point.x,0,1)&&numeric(point.y,0,1))))return null;
  if(!Array.isArray(input.labels)||input.labels.length>100||!input.labels.every(label=>typeof label==='string'&&/^[0-9a-f]{24}$/i.test(label)))return null;
  const draft:LocalDraft={pendingItem:value.pendingItem,input:{
   kind:input.kind as NoteKind,title:input.title,content:input.content,items:input.items.map(({id,text,done})=>({id,text,done})),
   drawing:input.drawing.map(({color,width,opacity,points})=>({color,width,...(opacity===undefined?{}:{opacity}),points:points.map(({x,y}:{x:number;y:number})=>({x,y}))})),
   labels:[...new Set<string>(input.labels)],color:input.color as NoteInput['color'],paperStyle:input.paperStyle as NoteInput['paperStyle'],
   pinned:input.pinned,remindAt:input.remindAt as string|null
  }};
  return hasDraftContent(draft)?draft:null;
 }catch{return null}
}
export function readDraft(storage:DraftStorage,owner:string):{draft:LocalDraft|null;ok:boolean}{
 try{
  const raw=storage.getItem(key(owner));if(raw===null)return {draft:null,ok:true};
  const draft=parseDraft(raw,owner);return {draft,ok:draft!==null};
 }catch{return {draft:null,ok:false}}
}
export function writeDraft(storage:DraftStorage,owner:string,draft:LocalDraft|null):boolean{
 try{
  if(hasDraftContent(draft)){
   const input=Object.fromEntries(ownedFields.map(field=>[field,draft!.input[field]]));
   const raw=JSON.stringify({version:1,owner,input,pendingItem:draft!.pendingItem});
   if(raw.length>4_000_000)return false;storage.setItem(key(owner),raw);
  }else storage.removeItem(key(owner));
  return true;
 }catch{return false}
}
