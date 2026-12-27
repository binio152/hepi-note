import {ApiError,type NoteApi} from './api.ts';
import type {Note,NotePatch,Label,NotePayload} from './model.ts';
export type SaveState='saving'|'error'|'conflict'|'idle';
type Entry={base:Note;pending:NotePatch;active?:NotePatch;view?:{base:Note;pending:NotePatch;active?:NotePatch;note:Note};state:SaveState;timer?:ReturnType<typeof setTimeout>;flight?:Promise<boolean>;paused:boolean;error?:string};
export type NoteSnapshot={notes:Note[];labels:Label[];order:string[];status:Record<string,{state:SaveState;error?:string}>;unsaved:boolean};
const dirty=(p:NotePatch)=>Object.keys(p).length>0;
export class NoteStore{
 private entries=new Map<string,Entry>();
 private labels:Label[]=[];
 private order:string[]=[];
 private listeners=new Set<()=>void>();
 private generation=0;
 private snapshot:NoteSnapshot={notes:[],labels:[],order:[],status:{},unsaved:false};
 private transport:NoteApi;private delay:number;
 constructor(transport:NoteApi,delay=550){this.transport=transport;this.delay=delay}
 subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener)}};
 getSnapshot=()=>this.snapshot;
 private viewOf(e:Entry):Note{
  // Authoritative DTOs and patch objects are replaced, never mutated. Keep
  // unchanged note references stable so memoized cards don't rerender on a
  // draft edit or a different note's save state.
  if(!e.active&&!dirty(e.pending)){e.view=undefined;return e.base}
  const v=e.view;
  if(v&&v.base===e.base&&v.active===e.active&&v.pending===e.pending)return v.note;
  const note={...e.base,...e.active,...e.pending};e.view={base:e.base,active:e.active,pending:e.pending,note};return note;
 }
 private emit(){
  const previous=this.snapshot,notes:Note[]=[],status:NoteSnapshot['status']=Object.create(null);
  let unchangedNotes=previous.notes.length===this.entries.size,unchangedStatus=Object.keys(previous.status).length===this.entries.size,unsaved=false;
  for(const [id,e] of this.entries){
   const note=this.viewOf(e),index=notes.length;notes.push(note);
   if(previous.notes[index]!==note)unchangedNotes=false;
   const prev=Object.hasOwn(previous.status,id)?previous.status[id]:undefined;
   if(prev&&prev.state===e.state&&prev.error===e.error)status[id]=prev;
   else{status[id]={state:e.state,error:e.error};unchangedStatus=false}
   if(e.active||dirty(e.pending))unsaved=true;
  }
  if(unchangedNotes&&unchangedStatus&&previous.labels===this.labels&&previous.order===this.order&&previous.unsaved===unsaved)return;
  this.snapshot={notes:unchangedNotes?previous.notes:notes,labels:this.labels,order:this.order,status:unchangedStatus?previous.status:status,unsaved};
  this.listeners.forEach(fn=>fn());
 }
 reset(payload:NotePayload={notes:[],labels:[]}){
  this.generation++;
  for(const e of this.entries.values())if(e.timer)clearTimeout(e.timer);
  this.entries.clear();this.labels=payload.labels;this.order=payload.order??[];
  for(const note of payload.notes)this.entries.set(note.id,{base:note,pending:{},state:'idle',paused:false});
  this.emit();
 }
 note(id:string){const entry=this.entries.get(id);return entry?this.viewOf(entry):undefined}
 add(note:Note){const entry=this.entries.get(note.id);if(entry){if(note.revision>=entry.base.revision)entry.base=note}else this.entries.set(note.id,{base:note,pending:{},state:'idle',paused:false});this.emit()}
 remove(id:string){const e=this.entries.get(id);if(e?.timer)clearTimeout(e.timer);this.entries.delete(id);this.emit()}
 setLabels(labels:Label[]){this.labels=[...labels];this.emit()}
 setOrder(order:string[]){this.order=[...order];this.emit()}
 /** Receive authoritative server state without overwriting any unsubmitted edits. */
 reconcile(payload:NotePayload){
  const incoming=new Map(payload.notes.map(n=>[n.id,n]));
  for(const [id,e] of this.entries){
   const note=incoming.get(id);
   if(note){
    if(!e.flight && note.revision>=e.base.revision){if(note.revision>e.base.revision&&dirty(e.pending)){e.state='conflict';e.paused=true;e.error='Có một phiên bản khác trên máy chủ.';if(e.timer)clearTimeout(e.timer)}e.base=note}
    incoming.delete(id);
   }else if(!e.flight&&!dirty(e.pending)){this.entries.delete(id)}
   else if(!e.flight){e.state='error';e.paused=true;e.error='Ghi chú không còn trên máy chủ. Sao chép nội dung trước khi rời trang.';}
  }
  for(const n of incoming.values())this.entries.set(n.id,{base:n,pending:{},state:'idle',paused:false});
  this.labels=payload.labels;this.order=payload.order??[];this.emit();
 }
 edit(id:string,patch:NotePatch,immediate=false){
  const e=this.entries.get(id);if(!e)return;
  e.pending={...e.pending,...patch};
  if(!e.paused){e.state='saving';e.error=undefined;}
  if(e.timer)clearTimeout(e.timer);
  if(!e.paused&&!e.flight){if(immediate)void this.save(id);else e.timer=setTimeout(()=>void this.save(id),this.delay)}
  this.emit();
 }
 private save(id:string):Promise<boolean>{
  const e=this.entries.get(id);if(!e)return Promise.resolve(false);
  if(e.flight)return e.flight;
  if(e.paused)return Promise.resolve(false);
  if(!dirty(e.pending)){e.state='idle';this.emit();return Promise.resolve(true)}
  if(e.timer)clearTimeout(e.timer);
  e.timer=undefined;
  const generation=this.generation,patch=e.pending,rev=e.base.revision;
  e.active=patch;e.pending={};e.state='saving';e.error=undefined;
  const valid=()=>this.generation===generation&&this.entries.get(id)===e;
  const flight=Promise.resolve().then(async()=>{
   try{
    const {note}=await this.transport.update(id,patch,rev);
    if(!valid())return false;
    if(note.id!==id||note.revision<=rev)throw new Error('Phiên bản lưu không hợp lệ.');
    e.base=note;e.active=undefined;e.state=dirty(e.pending)?'saving':'idle';return true;
   }catch(error){
    if(!valid())return false;
    e.pending={...patch,...e.pending};e.active=undefined;e.paused=true;
    e.state=error instanceof ApiError&&error.status===409?'conflict':'error';
    e.error=error instanceof Error?error.message:'Chưa lưu được thay đổi.';
    return false;
   }finally{
    if(valid()){
     e.flight=undefined;this.emit();
     if(!e.paused&&dirty(e.pending))e.timer=setTimeout(()=>void this.save(id),this.delay);
    }
   }
  });
  e.flight=flight;this.emit();return flight;
 }
 async flush(id:string){
  for(;;){
   const e=this.entries.get(id);if(!e||e.paused)return false;
   if(e.flight){if(!await e.flight)return false;continue}
   if(!dirty(e.pending))return true;
   if(!await this.save(id))return false;
  }
 }
 async flushAll(){const results=await Promise.all([...this.entries.keys()].map(id=>this.flush(id)));return results.every(Boolean)}
 async retry(id:string,choice:'retry'|'overwrite'|'server'){
  const e=this.entries.get(id);if(!e||e.flight)return false;
  const generation=this.generation;
  if(e.state==='conflict'||choice==='server'||choice==='overwrite'){
   if(choice==='retry')return false;
   try{
    const payload=await this.transport.load();if(this.generation!==generation||this.entries.get(id)!==e)return false;
    const latest=payload.notes.find(n=>n.id===id);
    if(!latest){e.error='Ghi chú đã bị xóa từ nơi khác. Nội dung của bạn vẫn còn trên màn hình.';this.emit();return false}
    e.base=latest;this.labels=payload.labels;this.order=payload.order??[];
    if(choice==='server'){e.pending={};e.error=undefined;e.paused=false;e.state='idle';this.emit();return true}
   }catch(error){if(this.generation===generation){e.error=error instanceof Error?error.message:'Không tải được phiên bản mới.';this.emit()}return false}
  }
  e.paused=false;e.state='saving';e.error=undefined;this.emit();return this.flush(id);
 }
}
