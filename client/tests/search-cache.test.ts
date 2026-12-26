import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyNote,makeNoteSearch,visibleNotes,type Note} from '../src/model.ts';
const stamp='2026-12-27T00:00:00.000Z';
const note=(i:number):Note=>({...emptyNote(),id:'note-'+i,title:'Ghi chú '+i,content:'Nội dung '+i,items:[],labels:['l'],drawing:[],attachments:[],archived:false,trashedAt:null,createdAt:stamp,updatedAt:stamp,revision:1});
test('cached accent-insensitive search includes notes beyond initial rendering and edited/renamed data',()=>{
 const rows=Array.from({length:240},(_,i)=>({...note(i),pinned:i<100}));
 const labels=[{id:'l',name:'Gia đình'}],search=makeNoteSearch(labels);
 assert.equal(visibleNotes(rows,'notes','gia dinh',labels,search).length,240);
 assert.equal(visibleNotes(rows,'notes','ghi chu 239',labels,search)[0].id,'note-239');
 const edited={...rows[239],title:'Việc học mới',content:'Mua vở'};
 assert.equal(visibleNotes([...rows.slice(0,239),edited],'notes','mua vo',labels,search)[0],edited);
 const renamed=[{id:'l',name:'Công việc'}],newSearch=makeNoteSearch(renamed);
 assert.equal(visibleNotes(rows,'notes','cong viec',renamed,newSearch).length,240);
 assert.equal(visibleNotes(rows,'notes','gia dinh',renamed,newSearch).length,0);
});
test('very long uncached notes still search exactly and archived/trash/reminder filters remain intact',()=>{
 const rows=[{...note(0),content:'x'.repeat(30000)+' Đích cuối'}, {...note(1),archived:true}, {...note(2),trashedAt:stamp}, {...note(3),remindAt:stamp}];
 const search=makeNoteSearch([]);
 assert.equal(visibleNotes(rows,'notes','dich cuoi',[],search)[0],rows[0]);
 assert.deepEqual(visibleNotes(rows,'archive','',[],search),[rows[1]]);
 assert.deepEqual(visibleNotes(rows,'trash','',[],search),[rows[2]]);
 assert.deepEqual(visibleNotes(rows,'reminders','',[],search),[rows[3]]);
});
