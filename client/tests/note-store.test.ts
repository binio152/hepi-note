import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NoteStore} from '../src/note-store.ts';
import {ApiError,type NoteApi} from '../src/api.ts';
import {emptyNote,visibleNotes,type Note,type NotePatch} from '../src/model.ts';
const stamp='2026-12-27T00:00:00.000Z';
const row=(id='n1'):Note=>({...emptyNote(),id,attachments:[],archived:false,trashedAt:null,createdAt:stamp,updatedAt:stamp,revision:1});
const tick=()=>new Promise(r=>setTimeout(r,0));
function fixture(){
 let current=[row(),row('n2')];const log:{id:string;patch:NotePatch;rev:number}[]=[];let reject:Error|null=null;let wait:Promise<void>|null=null;
 const transport:NoteApi={load:async()=>({notes:structuredClone(current),labels:[]}),update:async(id,patch,rev)=>{
  log.push({id,patch,rev});if(wait)await wait;
  if(reject){const e=reject;reject=null;throw e}
  const before=current.find(n=>n.id===id)!;
  if(before.revision!==rev)throw new ApiError(409,'revision_conflict','Conflict');
  const note={...before,...patch,revision:rev+1};
  current=current.map(n=>n.id===id?note:n);
  return{note:structuredClone(note)};
 }};
 const store=new NoteStore(transport,1000);store.reset({notes:structuredClone(current),labels:[]});
 return {store,log,get:()=>current,set:(notes:Note[])=>{current=notes},fail:(e:Error)=>{reject=e},hold:(p:Promise<void>)=>{wait=p}};
}
test('debounces title/content into one revision-aware patch and flushes',async()=>{
 const f=fixture();f.store.edit('n1',{title:'Hello'});f.store.edit('n1',{content:'World'});assert.equal(f.store.note('n1')!.content,'World');assert.equal(f.log.length,0);
 assert(await f.store.flush('n1'));assert.deepEqual(f.log,[{id:'n1',patch:{title:'Hello',content:'World'},rev:1}]);assert.equal(f.store.note('n1')!.revision,2);assert(!f.store.getSnapshot().unsaved);
});
test('edits during delayed save survive the response and use next revision',async()=>{
 const f=fixture();let release!:()=>void;f.hold(new Promise<void>(r=>{release=r}));
 f.store.edit('n1',{title:'first'},true);await tick();f.store.edit('n1',{title:'second',content:'newer'});assert.equal(f.store.note('n1')!.title,'second');
 release();assert(await f.store.flush('n1'));assert.equal(f.log.length,2);assert.equal(f.log[1].rev,2);assert.equal(f.get()[0].title,'second');assert.equal(f.get()[0].content,'newer');
});
test('separate note queues do not block each other',async()=>{
 const f=fixture();f.store.edit('n1',{title:'a'});f.store.edit('n2',{title:'b'});assert(await f.store.flushAll());
 assert.equal(f.log.length,2);assert.equal(f.get()[0].title,'a');assert.equal(f.get()[1].title,'b');
});
test('network error preserves merged draft; explicit retry only',async()=>{
 const f=fixture();f.fail(new ApiError(0,'network','offline'));f.store.edit('n1',{title:'draft'},true);await tick();
 assert.equal(f.store.getSnapshot().status.n1.state,'error');f.store.edit('n1',{content:'more'});
 assert.equal(f.store.note('n1')!.title,'draft');assert.equal(f.log.length,1);assert(await f.store.retry('n1','retry'));assert.equal(f.get()[0].content,'more');assert.equal(f.get()[0].title,'draft');
});
test('conflict never clobbers remote changes without explicit selection',async()=>{
 const f=fixture();f.set([{...row(),revision:2,title:'other',content:'remote'},row('n2')]);f.store.edit('n1',{title:'my draft'},true);await tick();
 assert.equal(f.store.getSnapshot().status.n1.state,'conflict');assert.equal(f.store.note('n1')!.title,'my draft');assert(!await f.store.retry('n1','retry'));
 assert(await f.store.retry('n1','overwrite'));assert.equal(f.get()[0].title,'my draft');assert.equal(f.get()[0].content,'remote');assert.equal(f.log.at(-1)!.rev,2);
});
test('choose server discards only that note draft and uses current remote version',async()=>{
 const f=fixture();f.set([{...row(),revision:2,title:'server'},row('n2')]);f.store.edit('n1',{title:'draft'},true);await tick();
 assert(await f.store.retry('n1','server'));assert.equal(f.store.note('n1')!.title,'server');assert(!f.store.getSnapshot().unsaved);
});
test('reset invalidates late responses from prior owner',async()=>{
 const f=fixture();let release!:()=>void;f.hold(new Promise<void>(r=>{release=r}));f.store.edit('n1',{title:'private'},true);await tick();
 f.store.reset({notes:[{...row(),title:'next owner'}],labels:[]});release();await tick();assert.equal(f.store.note('n1')!.title,'next owner');assert(!f.store.getSnapshot().unsaved);
});
test('refresh detects conflicting pending revisions rather than overwriting draft',()=>{
 const f=fixture();f.store.edit('n1',{title:'draft'});f.store.reconcile({notes:[{...row(),revision:2,title:'remote'},row('n2')],labels:[]});assert.equal(f.store.note('n1')!.title,'draft');assert.equal(f.store.getSnapshot().status.n1.state,'conflict');f.store.reset();
});
test('Vietnamese search recognizes text, checklist and labels; filters archive and trash',()=>{
 const labels=[{id:'l1',name:'Công việc'}];
 const notes=[{...row(),title:'Đi học',labels:['l1'],items:[{id:'i',text:'Mua vở',done:true}]},{...row('n2'),title:'Đi học khác',archived:true},{...row('n3'),title:'Đi học bỏ',trashedAt:stamp}];
 assert.equal(visibleNotes(notes,'notes','di hoc',labels).length,1);assert.equal(visibleNotes(notes,'notes','mua vo',labels).length,1);assert.equal(visibleNotes(notes,{label:'l1'},'cong viec',labels).length,1);assert.equal(visibleNotes(notes,'archive','di hoc',labels).length,1);assert.equal(visibleNotes(notes,'trash','di hoc',labels).length,1);
});
test('unrelated note identities stay stable through edits and saves, draft reference changes only for edited note',async()=>{
 const f=fixture(),initial=f.store.getSnapshot(),a=initial.notes[0],b=initial.notes[1];
 f.store.edit('n1',{title:'Draft'});
 const draft=f.store.getSnapshot();
 assert.notEqual(draft.notes[0],a);assert.equal(draft.notes[1],b);
 assert.equal(f.store.note('n1'),draft.notes[0]);assert.equal(f.store.note('n2'),b);
 assert(await f.store.flush('n1'));
 const saved=f.store.getSnapshot();assert.equal(saved.notes[1],b);assert.equal(saved.notes[0].title,'Draft');
 assert.notEqual(saved.notes[0],a);assert.equal(a.title,'');
});
test('immediate save does not notify listeners twice for an identical visible snapshot',async()=>{
 const f=fixture();let count=0;const unsubscribe=f.store.subscribe(()=>count++);
 f.store.edit('n1',{title:'Immediate'},true);
 assert.equal(count,1);
 await f.store.flush('n1');assert.equal(count,2);unsubscribe();
});
