import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyNote,makeNoteSearch,moveNoteOrder,visibleNotes,type Note} from '../src/model.ts';
import {NoteStore} from '../src/note-store.ts';
const row=(id:string,updatedAt:string,pinned=false,archived=false):Note=>({...emptyNote(),id,attachments:[],archived,trashedAt:null,pinned,createdAt:updatedAt,updatedAt,revision:1});
const noteA=row('a','2026-12-27T01:00:00Z'),noteB=row('b','2026-12-27T02:00:00Z'),noteC=row('c','2026-12-27T03:00:00Z'),noteP=row('p','2026-12-27T00:00:00Z',true),noteX=row('x','2026-12-27T05:00:00Z',false,true);
test('manual order moves to target slot, keeps group, new notes remain first, edit does not reshuffle',()=>{
 const notes=[noteA,noteB,noteC,noteP,noteX];const order=moveNoteOrder(notes,[],'c','a')!;
 assert.deepEqual(order,['b','a','c','p']);assert.equal(moveNoteOrder(notes,order,'a','p'),null);assert.equal(moveNoteOrder(notes,order,'a','x'),null);
 const edited={...noteA,updatedAt:'2026-12-28T01:00:00Z'};
 const fresh=row('new','2026-12-29T00:00:00Z');
 assert.deepEqual(visibleNotes([edited,noteB,noteC,noteP,noteX,fresh],'notes','',[],makeNoteSearch([]),order).map(n=>n.id),['p','new','b','a','c']);
});
test('store order sync/reconcile keeps note revisions and pending edits intact',()=>{
 const store=new NoteStore({load:async()=>({notes:[noteA,noteB],labels:[]}),update:async()=>({note:noteA})});
 store.reset({notes:[noteA,noteB],labels:[],order:['b','a']});
 store.setOrder(['a','b']);assert.deepEqual(store.getSnapshot().order,['a','b']);assert.equal(store.note('a')?.revision,1);
 store.reconcile({notes:[noteA,noteB],labels:[],order:['b','a']});assert.deepEqual(store.getSnapshot().order,['b','a']);
});
