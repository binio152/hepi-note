export type User = {id:string;username:string};
export const colors=['default','rose','peach','yellow','mint','sky','lavender','sand','gray'] as const;
export type Color=typeof colors[number];
export const colorNames:Record<Color,string>={default:'Mặc định',rose:'Hồng phấn',peach:'Cam đào',yellow:'Vàng nhạt',mint:'Xanh bạc hà',sky:'Xanh trời',lavender:'Oải hương',sand:'Nâu cát',gray:'Xám'};
export const paperStyles=['plain','ruled','grid','dotted','sticky','index','kraft','spiral','torn','washi'] as const;
export type PaperStyle=typeof paperStyles[number];
export const paperNames:Record<PaperStyle,string>={plain:'Giấy trơn',ruled:'Kẻ dòng',grid:'Ô vuông',dotted:'Chấm bi',sticky:'Giấy dán',index:'Thẻ mục',kraft:'Giấy kraft',spiral:'Sổ gáy lò xo',torn:'Giấy xé',washi:'Băng washi'};
export const paperColors:Record<PaperStyle,Color[]>={
 plain:['default','mint','rose','sky','lavender','yellow','peach','sand','gray'],
 ruled:['default','sky','mint','sand','gray','rose'],
 grid:['default','sky','mint','lavender','gray','yellow'],
 dotted:['default','lavender','mint','rose','sky','sand'],
 sticky:['default','yellow','peach','rose','mint','sky','lavender'],
 index:['default','yellow','sky','mint','rose','gray'],
 kraft:['default','sand','peach','mint','rose','gray'],
 spiral:['default','sky','lavender','mint','yellow','gray'],
 torn:['default','sand','rose','sky','mint','peach'],
 washi:['default','rose','mint','lavender','peach','sky','yellow'],
};
export type NoteKind='text'|'checklist'|'drawing';
export type Point={x:number;y:number};
export type Stroke={color:string;width:number;points:Point[];opacity?:number};
export type Item={id:string;text:string;done:boolean};
export type Attachment={id:string;name:string;mime:string;size:number;url:string};
export type Label={id:string;name:string};
export type Note={
 id:string;title:string;content:string;kind:NoteKind;items:Item[];drawing:Stroke[];attachments:Attachment[];
 labels:string[];color:Color;paperStyle:PaperStyle;pinned:boolean;archived:boolean;trashedAt:string|null;remindAt:string|null;
 createdAt:string;updatedAt:string;revision:number;
};
export type NotePatch=Partial<Pick<Note,'title'|'content'|'kind'|'items'|'drawing'|'labels'|'color'|'paperStyle'|'pinned'|'archived'|'trashedAt'|'remindAt'>>;
export type NoteInput=Pick<Note,'title'|'content'|'kind'|'items'|'drawing'|'labels'|'color'|'paperStyle'|'pinned'|'remindAt'>;
export type NotePayload={notes:Note[];labels:Label[];order?:string[]};
export const emptyNote=(kind:NoteKind='text'):NoteInput=>({title:'',content:'',kind,items:[],drawing:[],labels:[],color:'default',paperStyle:'plain',pinned:false,remindAt:null});
export type NoteView='notes'|'reminders'|'archive'|'trash'|{label:string};
export const fold=(s:string)=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/đ/gi,'d').toLowerCase().trim();
export type NoteSearch=(note:Note)=>string;
/** Weakly keyed by immutable note DTO; renamed labels create a new index.
 * Build the normalized text only on search, not during initial rendering. */
export function makeNoteSearch(labels:Label[]):NoteSearch{
 const labelNames=new Map<string,string>();
 for(const label of labels)if(!labelNames.has(label.id))labelNames.set(label.id,label.name);
 const cache=new WeakMap<Note,string>();let cachedChars=0;
 return note=>{
  const saved=cache.get(note);if(saved!==undefined)return saved;
  const value=fold([note.title,note.content,...note.items.map(i=>i.text),...note.labels.map(id=>labelNames.get(id)??'')].join(' '));
  // Bound additional normalized-text memory on mobile with unusually large
  // notebooks. Uncached long notes still participate in every full search.
  if(value.length<=12_000&&cachedChars+value.length<=2_000_000){cache.set(note,value);cachedChars+=value.length}
  return value;
 };
}
export function visibleNotes(notes:Note[],view:NoteView,query:string,labels:Label[],search:NoteSearch=makeNoteSearch(labels),order:readonly string[]=[]){
 const q=fold(query),rank=new Map(order.map((id,i)=>[id,i]));
 const manual=view==='notes'||typeof view==='object';
 const compareManual=(a:Note,b:Note)=>{if(!manual||!rank.size)return 0;const ar=rank.get(a.id),br=rank.get(b.id);return ar===undefined?(br===undefined?0:-1):br===undefined?1:ar-br};
 return notes.filter(note=>{
  if(view==='trash'? !note.trashedAt : !!note.trashedAt)return false;
  if(view==='archive'? !note.archived : view!=='trash'&&note.archived)return false;
  if(view==='reminders'&&!note.remindAt)return false;
  if(typeof view==='object'&&!note.labels.includes(view.label))return false;
  if(!q)return true;
  return search(note).includes(q);
 }).sort((a,b)=>(view==='notes'||typeof view==='object'?Number(b.pinned)-Number(a.pinned):0)|| compareManual(a,b)|| (view==='reminders'?(a.remindAt??'').localeCompare(b.remindAt??''):b.updatedAt.localeCompare(a.updatedAt)) || a.id.localeCompare(b.id));
}
const dateFormatter=new Intl.DateTimeFormat('vi-VN',{dateStyle:'medium',timeStyle:'short'});
const dayFormatter=new Intl.DateTimeFormat('vi-VN',{day:'numeric',month:'short'});
export const formatDate=(value:string)=>dateFormatter.format(new Date(value));
export const formatDay=(value:string)=>dayFormatter.format(new Date(value));
export const toLocalDateTime=(value:string|null)=>{if(!value)return '';const date=new Date(value);return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);};
export const newId=()=>crypto.randomUUID();
export const isDue=(note:Note,now=Date.now())=>!!note.remindAt&&Date.parse(note.remindAt)<=now;
export const titleOf=(note:Pick<Note,'title'|'content'|'items'|'kind'>)=>note.title.trim()||note.content.trim().split('\n')[0]||note.items.find(i=>i.text.trim())?.text|| (note.kind==='drawing'?'Bản vẽ':'Ghi chú không tên');

export function moveNoteOrder(notes:readonly Note[],order:readonly string[],sourceId:string,targetId:string):string[]|null{
 const active=notes.filter(n=>!n.archived&&!n.trashedAt).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id));
 const known=new Map(active.map(n=>[n.id,n])),source=known.get(sourceId),target=known.get(targetId);
 if(!source||!target||sourceId===targetId||source.pinned!==target.pinned)return null;
 const existing=[...new Set(order.filter(id=>known.has(id)))],ranked=new Set(existing);
 const next=[...active.map(n=>n.id).filter(id=>!ranked.has(id)),...existing],from=next.indexOf(sourceId),to=next.indexOf(targetId);
 next.splice(from,1);next.splice(to,0,sourceId);return next;
}
