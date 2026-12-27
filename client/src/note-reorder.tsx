import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
type Drag={source:string;target:string|null;pointer:number;touch:boolean;startX:number;startY:number;x:number;y:number;active:boolean;frame:number;timer:number;card:HTMLElement;ghost:HTMLElement|null;offsetX:number;offsetY:number;cleanup:()=>void};
type View={source:string;target:string|null}|null;
const openControl='.card-title,.card-content,.card-image,.card-drawing';
export function isOrderSurface(target:EventTarget|null){
 if(!(target instanceof Element))return false;
 const control=target.closest('button,a,input,select,textarea,label,[contenteditable=true],[role=button]');
 return !control||control.matches(openControl);
}
/** Direct card drag. Touch holds first, allowing normal taps and vertical scroll.
 * Source stays in the grid; a noninteractive ghost follows the pointer. */
export function useNoteReorder(enabled:boolean,onMove:(source:string,target:string)=>void){
 const ref=useRef<Drag|null>(null),[active,setActive]=useState<View>(null),moveRef=useRef(onMove),suppressUntil=useRef(0);moveRef.current=onMove;
 const finish=(commit:boolean)=>{const d=ref.current;if(!d)return;ref.current=null;clearTimeout(d.timer);cancelAnimationFrame(d.frame);d.cleanup();d.ghost?.remove();if(d.card.hasPointerCapture(d.pointer))d.card.releasePointerCapture(d.pointer);if(d.active)suppressUntil.current=Date.now()+500;setActive(null);if(commit&&d.active&&d.target&&d.target!==d.source)moveRef.current(d.source,d.target)};
 useEffect(()=>{if(!enabled){finish(false);setActive(null)}},[enabled]);
 useEffect(()=>{const click=(e:MouseEvent)=>{if(suppressUntil.current>Date.now()&&e.detail!==0&&e.target instanceof Element&&e.target.closest('[data-note-id]')){suppressUntil.current=0;e.preventDefault();e.stopImmediatePropagation()}};document.addEventListener('click',click,true);return()=>{document.removeEventListener('click',click,true);const d=ref.current;if(d){ref.current=null;clearTimeout(d.timer);cancelAnimationFrame(d.frame);d.cleanup();d.ghost?.remove();if(d.card.hasPointerCapture(d.pointer))d.card.releasePointerCapture(d.pointer)}}},[]);
 function locate(d:Drag){
  const grid=d.card.closest<HTMLElement>('[data-order-group]');if(!grid)return null;
  const rect=grid.getBoundingClientRect();
  if(d.x<rect.left-8||d.x>rect.right+8||d.y<rect.top-8||d.y>rect.bottom+8)return null;
  const direct=document.elementFromPoint(d.x,d.y)?.closest<HTMLElement>('[data-note-id]');
  if(direct&&grid.contains(direct))return direct.dataset.noteId===d.source?null:direct.dataset.noteId??null;
  let best:string|null=null,dist=18;
  for(const card of grid.querySelectorAll<HTMLElement>('[data-note-id]')){
   if(card.dataset.noteId===d.source)continue;const r=card.getBoundingClientRect();
   const distance=Math.hypot(Math.max(r.left-d.x,0,d.x-r.right),Math.max(r.top-d.y,0,d.y-r.bottom));
   if(distance<dist){dist=distance;best=card.dataset.noteId??null}
  }
  return best;
 }
 function update(d:Drag){if(d.ghost)d.ghost.style.setProperty('transform','translate3d('+(d.x-d.offsetX)+'px,'+(d.y-d.offsetY)+'px,0)','important');const next=locate(d);if(next!==d.target){d.target=next;setActive({source:d.source,target:next})}}
 function scrollLoop(d:Drag){if(ref.current!==d||!d.active)return;const top=document.querySelector('.topbar')?.getBoundingClientRect().bottom??0;const low=Math.max(64,top+45),high=window.innerHeight-68;const dy=d.y<low?-Math.min(15,(low-d.y)/4):d.y>high?Math.min(15,(d.y-high)/4):0;if(dy){window.scrollBy(0,dy);update(d)}d.frame=requestAnimationFrame(()=>scrollLoop(d))}
 function activate(d:Drag){if(ref.current!==d||d.active)return;d.active=true;clearTimeout(d.timer);const rect=d.card.getBoundingClientRect();d.offsetX=d.startX-rect.left;d.offsetY=d.startY-rect.top;
  const ghost=d.card.cloneNode(true) as HTMLElement;ghost.removeAttribute('data-note-id');ghost.removeAttribute('data-order-state');ghost.removeAttribute('id');ghost.setAttribute('aria-hidden','true');ghost.inert=true;ghost.classList.add('note-drag-ghost');ghost.style.width=rect.width+'px';ghost.style.height=rect.height+'px';for(const el of ghost.querySelectorAll('[id]'))el.removeAttribute('id');d.ghost=ghost;document.body.append(ghost);setActive({source:d.source,target:null});
  try{d.card.setPointerCapture(d.pointer)}catch{/* document listeners remain active */}update(d);d.frame=requestAnimationFrame(()=>scrollLoop(d));
 }
 function start(e:ReactPointerEvent<HTMLElement>,id:string){
  if(!enabled||ref.current||!e.isPrimary||e.button!==0||!isOrderSurface(e.target))return;suppressUntil.current=0;
  const touch=e.pointerType==='touch',d:Drag={source:id,target:null,pointer:e.pointerId,touch,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,active:false,frame:0,timer:0,card:e.currentTarget,ghost:null,offsetX:0,offsetY:0,cleanup:()=>{}};
  ref.current=d;
  const move=(ev:PointerEvent)=>{if(ref.current!==d||ev.pointerId!==d.pointer)return;d.x=ev.clientX;d.y=ev.clientY;const distance=Math.hypot(d.x-d.startX,d.y-d.startY);if(!d.active){if(distance<8)return;if(touch){finish(false);return}activate(d)}if(d.active){ev.preventDefault();update(d)}};
  const up=(ev:PointerEvent)=>{if(ref.current!==d||ev.pointerId!==d.pointer)return;if(d.active){d.x=ev.clientX;d.y=ev.clientY;update(d);ev.preventDefault()}finish(true)};
  const cancel=(ev:PointerEvent)=>{if(ev.pointerId===d.pointer)finish(false)};
  const touchMove=(ev:TouchEvent)=>{if(ref.current!==d)return;if(ev.touches.length!==1){finish(false);return}if(d.active)ev.preventDefault();else if(Math.hypot(ev.touches[0].clientX-d.startX,ev.touches[0].clientY-d.startY)>=8)finish(false)};
  const touchStart=(ev:TouchEvent)=>{if(ev.touches.length>1)finish(false)};
  const key=(ev:KeyboardEvent)=>{if(ev.key==='Escape'){ev.preventDefault();finish(false)}};
  const noContext=(ev:MouseEvent)=>{if(d.active)ev.preventDefault()};
  const blur=()=>finish(false);
  document.addEventListener('pointermove',move,{passive:false,capture:true});document.addEventListener('pointerup',up,true);document.addEventListener('pointercancel',cancel,true);document.addEventListener('touchmove',touchMove,{passive:false,capture:true});document.addEventListener('touchstart',touchStart,{passive:true,capture:true});document.addEventListener('keydown',key,true);document.addEventListener('contextmenu',noContext,true);window.addEventListener('blur',blur);
  d.cleanup=()=>{document.removeEventListener('pointermove',move,true);document.removeEventListener('pointerup',up,true);document.removeEventListener('pointercancel',cancel,true);document.removeEventListener('touchmove',touchMove,true);document.removeEventListener('touchstart',touchStart,true);document.removeEventListener('keydown',key,true);document.removeEventListener('contextmenu',noContext,true);window.removeEventListener('blur',blur)};
  if(touch)d.timer=window.setTimeout(()=>activate(d),380);
 }
 function grip(id:string,items:readonly string[],label:string){
  return <button type="button" className="note-order-handle" aria-label={'Di chuyển '+label} title="Dùng phím mũi tên để đổi vị trí trong nhóm" disabled={!enabled} onClick={e=>{e.preventDefault();e.stopPropagation()}} onKeyDown={e=>{
   if(!enabled)return;const at=items.indexOf(id),dir=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:e.key==='ArrowRight'||e.key==='ArrowDown'?1:0;
   if(!dir||at<0)return;e.preventDefault();const target=items[at+dir];if(target)moveRef.current(id,target);
  }}><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">{[8,16].flatMap(x=>[5,12,19].map(y=><circle key={x+'-'+y} cx={x} cy={y} r="2"/>))}</svg></button>
 }
 return{active,grip,start,cancel:()=>finish(false)}
}
