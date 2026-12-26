import {useEffect,useRef,useState} from 'react';
import type {PointerEvent as ReactPointerEvent,MouseEvent as ReactMouseEvent} from 'react';
import type {Point,Stroke} from './model.ts';
import {Icon} from './icons';
const W=800,H=500,MAX_POINTS=20_000,MAX_STROKES=500;
export const PEN_COLORS=['#30423b','#648262','#437d9d','#c45c55','#9a6baf','#d2a03c'];
let previewObserver:IntersectionObserver|undefined;
const previewCallbacks=new WeakMap<Element,()=>void>();
function observePreview(element:Element,show:()=>void){
 if(typeof IntersectionObserver==='undefined'){show();return()=>{}}
 previewObserver??=new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting){previewObserver?.unobserve(entry.target);const cb=previewCallbacks.get(entry.target);previewCallbacks.delete(entry.target);cb?.()}
 },{rootMargin:'500px 0px'});
 previewCallbacks.set(element,show);previewObserver.observe(element);
 return()=>{previewObserver?.unobserve(element);previewCallbacks.delete(element)};
}
export function DrawingPreview({strokes,className=''}:{strokes:Stroke[];className?:string}){
 const element=useRef<SVGSVGElement>(null),[visible,setVisible]=useState(()=>typeof IntersectionObserver==='undefined');
 useEffect(()=>{if(visible||!element.current)return;return observePreview(element.current,()=>setVisible(true))},[visible]);
 // The same SVG viewBox/size/paper background is painted immediately; its
 // potentially large stroke DOM is populated only near the viewport.
 return <svg ref={element} className={'drawing-preview '+className} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">{visible&&strokes.map((stroke,i)=><StrokePath key={i} stroke={stroke}/>)}</svg>;
}
function StrokePath({stroke}:{stroke:Stroke}){
 const {points,color,width}=stroke;
 if(points.length===1)return <circle cx={points[0].x*W} cy={points[0].y*H} r={width/2} fill={color} opacity={stroke.opacity??1}/>;
 return <polyline points={points.map(p=>`${p.x*W},${p.y*H}`).join(' ')} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" opacity={stroke.opacity??1}/>;
}
const hit=(p:Point,s:Stroke)=>{
 const reach=14+s.width/2;
 for(let i=0;i<s.points.length;i++){
  const a=s.points[i],b=s.points[Math.min(i+1,s.points.length-1)],dx=(b.x-a.x)*W,dy=(b.y-a.y)*H,px=(p.x-a.x)*W,py=(p.y-a.y)*H,t=Math.max(0,Math.min(1,(px*dx+py*dy)/(dx*dx+dy*dy||1)));
  if(Math.hypot(px-dx*t,py-dy*t)<reach)return true;
 }return false;
};
export function DrawingEditor({strokes,onChange,disabled=false}:{strokes:Stroke[];onChange:(s:Stroke[])=>void;disabled?:boolean}){
 const [color,setColor]=useState(PEN_COLORS[0]),[width,setWidth]=useState(4),[tool,setTool]=useState<'pen'|'marker'|'eraser'>('pen'),[preview,setPreview]=useState<Stroke|null>(null),[erased,setErased]=useState<Stroke[]|null>(null);
 const [undo,setUndo]=useState<Stroke[][]>([]),[redo,setRedo]=useState<Stroke[][]>([]);
 const active=useRef<{id:number;stroke:Stroke}|{id:number;eraser:Stroke[]}|null>(null);
 // On touch browsers a compatibility click can be omitted after a
 // pointer-captured drawing gesture. Handle a genuine toolbar tap at
 // pointer-up as a fallback; keep native click/keyboard and deduplicate it.
 const toolbarTap=useRef<{key:string;id:number;x:number;y:number;handled:boolean;at:number}|null>(null);
 const tapAction=(key:string,action:()=>void)=>({
  onPointerDown:(event:ReactPointerEvent<HTMLButtonElement>)=>{
   toolbarTap.current=event.pointerType==='touch'?{key,id:event.pointerId,x:event.clientX,y:event.clientY,handled:false,at:0}:null;
  },
  onPointerCancel:()=>{toolbarTap.current=null},
  onPointerUp:(event:ReactPointerEvent<HTMLButtonElement>)=>{
   const tap=toolbarTap.current;
   if(event.pointerType!=='touch'||!tap||tap.key!==key||tap.id!==event.pointerId||Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>14)return;
   tap.handled=true;action();tap.at=Date.now();
  },
  onClick:(event:ReactMouseEvent<HTMLButtonElement>)=>{
   const tap=toolbarTap.current;toolbarTap.current=null;
   const pointerType=(event.nativeEvent as PointerEvent).pointerType;
   if(tap?.key===key&&tap.handled&&Date.now()-tap.at<1200&&(event.detail>0||pointerType==='touch'))return;
   action();
  },
 });
 const count=strokes.reduce((n,s)=>n+s.points.length,0),atLimit=strokes.length>=MAX_STROKES||count>=MAX_POINTS;
 const apply=(next:Stroke[])=>{if(next===strokes)return;setUndo(history=>[...history.slice(-24),strokes]);setRedo([]);onChange(next)};
 const undoAction=()=>{if(!undo.length&&!strokes.length)return;setRedo(history=>[...history,strokes]);onChange(undo.at(-1)??strokes.slice(0,-1));setUndo(history=>history.slice(0,-1))};
 const redoAction=()=>{if(!redo.length)return;setUndo(history=>[...history,strokes]);onChange(redo.at(-1)!);setRedo(history=>history.slice(0,-1))};
 const point=(event:ReactPointerEvent<SVGSVGElement>):Point=>{const r=event.currentTarget.getBoundingClientRect();return {x:Math.max(0,Math.min(1,(event.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(event.clientY-r.top)/r.height))}};
 const begin=(event:ReactPointerEvent<SVGSVGElement>)=>{
  if(disabled||active.current||(atLimit&&tool!=='eraser')||event.button!==0)return;
  event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);
  if(tool==='eraser'){const next=strokes.filter(s=>!hit(point(event),s));active.current={id:event.pointerId,eraser:next};setErased(next);return}
  const stroke:Stroke={color,width:tool==='marker'?Math.max(12,width*3):width,opacity:tool==='marker'?.35:1,points:[point(event)]};active.current={id:event.pointerId,stroke};setPreview(stroke);
 };
 const move=(event:ReactPointerEvent<SVGSVGElement>)=>{
  const current=active.current;if(!current||current.id!==event.pointerId)return;
  const p=point(event);
  if('eraser' in current){current.eraser=current.eraser.filter(s=>!hit(p,s));setErased(current.eraser);return}
  const previous=current.stroke.points.at(-1)!;
  if(current.stroke.points.length>=800||count+current.stroke.points.length>=MAX_POINTS||Math.hypot(p.x-previous.x,p.y-previous.y)<0.0015)return;
  current.stroke={...current.stroke,points:[...current.stroke.points,p]};setPreview(current.stroke);
 };
 const end=(event:ReactPointerEvent<SVGSVGElement>)=>{
  const current=active.current;if(!current||current.id!==event.pointerId)return;
  active.current=null;setPreview(null);setErased(null);
  if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  if('eraser' in current){if(current.eraser.length!==strokes.length)apply(current.eraser)}else apply([...strokes,current.stroke]);
 };
 const cancel=()=>{active.current=null;setPreview(null);setErased(null)};
 return <div className="draw-editor">
  <svg className="draw-surface" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Khung vẽ bằng chuột hoặc chạm" onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel}>
   {(erased??strokes).map((stroke,i)=><StrokePath key={i} stroke={stroke}/>)}{preview&&<StrokePath stroke={preview}/>}
  </svg>
  <div className="draw-toolbar">
   <div className="drawing-modes" role="group" aria-label="Dụng cụ vẽ">{([{id:'pen',icon:'draw',name:'Bút'},{id:'marker',icon:'marker',name:'Bút dạ'},{id:'eraser',icon:'eraser',name:'Tẩy'}] as const).map(m=><button key={m.id} type="button" className="icon-btn" title={m.name} aria-label={m.name} aria-pressed={tool===m.id} disabled={disabled} {...tapAction('tool:'+m.id,()=>setTool(m.id))}><Icon name={m.icon}/></button>)}</div>
   <div className="pen-palette" aria-label="Màu bút">{PEN_COLORS.map((c,i)=><button key={c} type="button" className="pen" aria-label={['Đen','Xanh lá','Xanh dương','Đỏ','Tím','Vàng'][i]} aria-pressed={color===c} disabled={disabled||tool==='eraser'} style={{background:c}} {...tapAction('color:'+c,()=>setColor(c))}>{color===c&&<Icon name="check" width="16" height="16"/>}</button>)}<label className="custom-pen-color" title="Màu bút tùy chỉnh"><input type="color" aria-label="Màu bút tùy chỉnh" value={color} disabled={disabled||tool==='eraser'} onChange={e=>setColor(e.target.value)}/></label></div>
   <label className="pen-width">Nét bút <select value={width} disabled={disabled||tool==='eraser'} onChange={e=>setWidth(+e.target.value)}><option value={2}>Mảnh</option><option value={4}>Vừa</option><option value={8}>Đậm</option><option value={12}>Rộng</option></select></label>
   <div className="draw-actions"><button type="button" className="icon-btn" aria-label="Hoàn tác nét bút" title="Hoàn tác nét bút" disabled={disabled||(!undo.length&&!strokes.length)} {...tapAction('undo',undoAction)}><Icon name="undo"/></button><button type="button" className="icon-btn" aria-label="Làm lại nét bút" title="Làm lại nét bút" disabled={disabled||!redo.length} {...tapAction('redo',redoAction)}><Icon name="redo"/></button><button type="button" className="quiet-btn" disabled={disabled||!strokes.length} {...tapAction('clear',()=>{if(confirm('Xóa toàn bộ bản vẽ?'))apply([])})}>Xóa nét</button></div>
  </div>
  {!strokes.length&&<p className="muted tiny draw-hint">Dùng chuột hoặc ngón tay để phác họa.</p>}
  {atLimit&&<p className="muted tiny">Bản vẽ đã đạt giới hạn nét. Xóa bớt để vẽ tiếp.</p>}
 </div>
}
