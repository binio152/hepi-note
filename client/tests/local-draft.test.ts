import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hasDraftContent,makeDraft,noteForDraft,patchDraft,prepareDraft,readDraft,writeDraft} from '../src/local-draft.ts';
const owner='a'.repeat(24),other='b'.repeat(24),label='c'.repeat(24);
function memory(){
 const values=new Map<string,string>();
 return {values,getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v)},removeItem:(k:string)=>{values.delete(k)}};
}
test('untouched draft never persists, accidental new does not produce server fields',()=>{
 const storage=memory(),draft=makeDraft('drawing',label);
 assert.equal(hasDraftContent(draft),false);
 assert.equal(writeDraft(storage,owner,draft),true);assert.equal(storage.values.size,0);
 assert.deepEqual(readDraft(storage,owner),{draft:null,ok:true});
 assert.equal(noteForDraft(draft).id,'local-draft');assert.equal(noteForDraft(draft).revision,0);
});
test('keeps latest nonempty draft by account, including title and content, until clear',()=>{
 const storage=memory();
 let draft=patchDraft(makeDraft('text',label),{title:'Ghi nhớ',content:'Thử bản nháp',pinned:true});
 assert.equal(writeDraft(storage,owner,draft),true);
 assert.deepEqual(readDraft(storage,owner).draft,draft);
 assert.equal(readDraft(storage,other).draft,null);
 draft=patchDraft(draft,{content:'Mới nhất',archived:true,trashedAt:'ignored'});
 assert.equal(writeDraft(storage,owner,draft),true);assert.equal(storage.values.size,1);
 const restored=readDraft(storage,owner).draft!;
 assert.equal(restored.input.content,'Mới nhất');assert.equal('archived' in restored.input,false);
 assert.deepEqual(prepareDraft(restored,[label]).labels,[label]);
 assert.deepEqual(prepareDraft(restored,[]).labels,[]);
 assert.equal('id' in prepareDraft(restored,[]),false);
 assert.equal('attachments' in prepareDraft(restored,[]),false);
 assert.equal(writeDraft(storage,owner,null),true);assert.equal(readDraft(storage,owner).draft,null);
});
test('preserves unsubmitted checklist item and drawing without binary assets',()=>{
 const storage=memory();
 const draft={...patchDraft(makeDraft('checklist'),{items:[{id:'1',text:'Mục đã thêm',done:false}]}),pendingItem:'Việc chưa bấm Thêm'};
 assert.equal(writeDraft(storage,owner,draft),true);
 const restored=readDraft(storage,owner).draft!;
 assert.equal(restored.pendingItem,draft.pendingItem);
 assert.deepEqual(prepareDraft(restored,[]).items.map(item=>item.text),['Mục đã thêm','Việc chưa bấm Thêm']);
 assert.equal(restored.input.items.length,1);
 const drawing=patchDraft(makeDraft('drawing'),{drawing:[{color:'#123456',width:2,points:[{x:0.2,y:0.3}]}]});
 assert.equal(writeDraft(storage,owner,drawing),true);
 assert.deepEqual(readDraft(storage,owner).draft,drawing);
});
test('clearing the last content removes stale draft; corrupt or blocked storage yields warning state',()=>{
 const storage=memory(),draft=patchDraft(makeDraft(),{content:'A'});
 writeDraft(storage,owner,draft);
 writeDraft(storage,owner,patchDraft(draft,{content:'  '}));assert.equal(storage.values.size,0);
 writeDraft(storage,owner,draft);
 const [entry]=storage.values.keys();storage.values.set(entry,'{broken');
 assert.deepEqual(readDraft(storage,owner),{draft:null,ok:false});
 const failed={getItem:()=>{throw Error('blocked')},setItem:()=>{throw Error('quota')},removeItem:()=>{throw Error('blocked')}};
 assert.equal(writeDraft(failed,owner,draft),false);assert.equal(writeDraft(failed,owner,null),false);
 assert.equal(readDraft(failed,owner).ok,false);
});
