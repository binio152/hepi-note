import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
type Drag={source:string;target:string|null;group:string;pointer:number;startX:number;startY:number;x:number;y:number;moved:boolean;frame:number;handle:HTMLButtonElement};
type View={source:string;target:string|null}|null;
/** Stable-slot drag: only the grip captures touch. The source stays in the
 * grid; destination highlights and DOM order changes once on release. */
export function useNoteReorder(enabled:boolean,onMove:(source:string,target:string)=>void){
 const ref=useRef<Drag|null>(null),[active,setActive]=useState<View>(null),moveRef=useRef(onMove);moveRef.current=onMove;
 const finish=(commit:boolean)=>{const d=ref.current;if(!d)return;ref.current=null;cancelAnimationFrame(d.frame);if(d.handle.hasPointerCapture(d.pointer))d.handle.releasePointerCapture(d.pointer);setActive(null);if(commit&&d.moved&&d.target&&d.target!==d.source)moveRef.current(d.source,d.target)};
 useEffect(()=>{if(!enabled){finish(false);setActive(null)}},[enabled]);
 useEffect(()=>()=>{const d=ref.current;if(d){cancelAnimationFrame(d.frame);ref.current=null;if(d.handle.hasPointerCapture(d.pointer))d.handle.releasePointerCapture(d.pointer)}},[]);
 function locate(d:Drag){
  const grid=d.handle.closest<HTMLElement>('[data-order-group]');if(!grid)return null;
  const rect=grid.getBoundingClientRect();
  if(d.x<rect.left-8||d.x>rect.right+8||d.y<rect.top-8||d.y>rect.bottom+8)return null;
  const direct=document.elementFromPoint(d.x,d.y)?.closest<HTMLElement>('[data-note-id]');
  if(direct&&grid.contains(direct))return direct.dataset.noteId===d.source?null:direct.dataset.noteId??null;
  // Grid gaps are part of the drop area; accept the nearest visible card
  // only when very close, never a different section or unrelated control.
  let best:string|null=null,dist=18;
  for(const card of grid.querySelectorAll<HTMLElement>('[data-note-id]')){
   if(card.dataset.noteId===d.source)continue;const r=card.getBoundingClientRect();
   const distance=Math.hypot(Math.max(r.left-d.x,0,d.x-r.right),Math.max(r.top-d.y,0,d.y-r.bottom));
   if(distance<dist){dist=distance;best=card.dataset.noteId??null}
  }
  return best;
 }
 function update(d:Drag){const next=locate(d);if(next!==d.target){d.target=next;setActive({source:d.source,target:next})}}
 function scrollLoop(d:Drag){if(ref.current!==d||!d.moved)return;const top=document.querySelector('.topbar')?.getBoundingClientRect().bottom??0;const low=Math.max(64,top+45),high=window.innerHeight-68;const dy=d.y<low?-Math.min(15,(low-d.y)/4):d.y>high?Math.min(15,(d.y-high)/4):0;if(dy){window.scrollBy(0,dy);update(d)}d.frame=requestAnimationFrame(()=>scrollLoop(d))}
 function start(e:ReactPointerEvent<HTMLButtonElement>,id:string,group:string){
  if(!enabled||ref.current||e.button!==0)return;e.preventDefault();e.stopPropagation();
  const d:Drag={source:id,target:null,group,pointer:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,moved:false,frame:0,handle:e.currentTarget};
  ref.current=d;try{e.currentTarget.setPointerCapture(e.pointerId)}catch{ref.current=null}
 }
 function pointerMove(e:ReactPointerEvent<HTMLButtonElement>){const d=ref.current;if(!d||d.pointer!==e.pointerId)return;e.preventDefault();d.x=e.clientX;d.y=e.clientY;if(!d.moved&&Math.hypot(d.x-d.startX,d.y-d.startY)<8)return;if(!d.moved){d.moved=true;setActive({source:d.source,target:null});d.frame=requestAnimationFrame(()=>scrollLoop(d))}update(d)}
 function end(e:ReactPointerEvent<HTMLButtonElement>){const d=ref.current;if(!d||d.pointer!==e.pointerId)return;e.preventDefault();d.x=e.clientX;d.y=e.clientY;if(d.moved)update(d);finish(true)}
 function grip(id:string,group:string,items:readonly string[],label:string){
  return <button type="button" className="note-order-handle" aria-label={'Di chuyển '+label} title="Giữ và kéo trong cùng nhóm; phím mũi tên để đổi vị trí" disabled={!enabled} onPointerDown={e=>start(e,id,group)} onPointerMove={pointerMove} onPointerUp={end} onPointerCancel={()=>finish(false)} onLostPointerCapture={()=>finish(false)} onClick={e=>{e.preventDefault();e.stopPropagation()}} onKeyDown={e=>{
   if(!enabled)return;if(e.key==='Escape'){finish(false);return}
   const at=items.indexOf(id),dir=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:e.key==='ArrowRight'||e.key==='ArrowDown'?1:0;
   if(!dir||at<0)return;e.preventDefault();const target=items[at+dir];if(target)moveRef.current(id,target);
  }}><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">{[8,16].flatMap(x=>[5,12,19].map(y=><circle key={x+'-'+y} cx={x} cy={y} r="2"/>))}</svg></button>
 }
 return{active,grip,cancel:()=>finish(false)}
}
