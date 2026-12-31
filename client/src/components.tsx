import {memo,useEffect,useRef,useState} from 'react';
import type {ReactNode,FormEvent,PointerEvent as ReactPointerEvent} from 'react';
import {Icon,Brand,EmptyArt,type IconName} from './icons';
import {paperStyles,paperNames,paperColors,colorNames,formatDate,formatDay,isDue,newId,toLocalDateTime,titleOf,type Item,type Note,type NotePatch,type Label,type NoteKind} from './model';
import {DrawingEditor,DrawingPreview} from './Drawing';
import {attachmentPath} from './images';
import type {SaveState} from './note-store';
export function IconButton({icon,label,onClick,pressed,disabled,className=''}:{icon:IconName;label:string;onClick:()=>void;pressed?:boolean;disabled?:boolean;className?:string}){
 return <button type="button" className={'icon-btn '+className} aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onClick={e=>{e.stopPropagation();onClick()}}><Icon name={icon}/></button>
}
export function Dialog({label,children,onClose,className=''}:{label:string;children:ReactNode;onClose:()=>void;className?:string}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const el=ref.current;if(el&&!el.open)el.showModal();
  return()=>{if(el?.open)el.close()};
 },[]);
 return <dialog ref={ref} className={'dialog '+className} aria-label={label} onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===e.currentTarget)onClose()}}><div className="dialog-surface">{children}</div></dialog>
}
export function AuthScreen({onSubmit,error,busy}:{onSubmit:(mode:'login'|'register',username:string,password:string)=>Promise<void>;error:string;busy:boolean}){
 const [mode,setMode]=useState<'login'|'register'>('login'),[username,setUsername]=useState(''),[password,setPassword]=useState(''),[show,setShow]=useState(false);
 const submit=(e:FormEvent)=>{e.preventDefault();if(!busy)void onSubmit(mode,username.trim(),password)};
 return <main className="auth-page"><div className="auth-brand"><Brand/></div><section className="auth-shell">
  <div className="auth-illustration"><EmptyArt/><p className="eyebrow">một góc nhỏ cho riêng bạn</p><h1>Những điều nhỏ,<br/> <em>đừng để quên.</em></h1><p>Ghi ý tưởng, lên danh sách, phác họa hoặc lưu một khoảnh khắc đáng nhớ.</p><div className="auth-doodle-line"><Icon name="spark"/> Viết theo cách của bạn</div></div>
  <div className="auth-form"><h2>{mode==='login'?'Chào bạn trở lại!':'Tạo sổ tay của bạn'}</h2><p className="muted">{mode==='login'?'Mở sổ tay và tiếp tục những điều dang dở.':'Chỉ cần tên đăng nhập và mật khẩu.'}</p>
   <form onSubmit={submit}>
    <label>Tên đăng nhập<input autoComplete="username" required minLength={2} maxLength={40} pattern="[\p{L}\p{N}][\p{L}\p{N}_.\-]{1,39}" value={username} onChange={e=>setUsername(e.target.value)} placeholder="Ví dụ: ban.hopi" disabled={busy}/></label>
    <label>Mật khẩu<div className="password-wrap"><input required minLength={8} maxLength={128} type={show?'text':'password'} autoComplete={mode==='login'?'current-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Ít nhất 8 ký tự" disabled={busy}/><IconButton icon={show?'eyeOff':'eye'} label={show?'Ẩn mật khẩu':'Hiện mật khẩu'} onClick={()=>setShow(!show)}/></div></label>
    {error&&<p className="error-message" role="alert">{error}</p>}
    <button className="primary-btn auth-submit" disabled={busy} type="submit">{busy?'Đang xử lý…':mode==='login'?'Đăng nhập':'Tạo tài khoản'}<Icon name="arrowRight"/></button>
   </form>
   <p className="switch-auth">{mode==='login'?'Chưa có tài khoản?':'Đã có tài khoản?'} <button type="button" className="text-btn" disabled={busy} onClick={()=>{setMode(mode==='login'?'register':'login');setPassword('')}}>{mode==='login'?'Đăng ký':'Đăng nhập'}</button></p>
  </div>
 </section><footer className="auth-footer">Hepi Note <Icon name="spark" width="14" height="14"/> Một chút gọn gàng, mỗi ngày.</footer></main>
}
export const NoteCard=memo(function NoteCard({note,labels,onOpen,onEdit,onDelete,status,due,locked=false,orderGrip,onOrderStart,orderState}:{note:Note;labels:Label[];onOpen:(id:string)=>void;onEdit:(id:string,patch:NotePatch)=>void;onDelete:(note:Note)=>void;status?:SaveState;due:boolean;locked?:boolean;orderGrip?:import("react").ReactNode;onOrderStart?:(e:ReactPointerEvent<HTMLElement>)=>void;orderState?:"source"|"target"}){
 const assigned=labels.filter(l=>note.labels.includes(l.id));const firstImage=note.attachments[0],src=firstImage&&attachmentPath(firstImage.url);
 const open=()=>onOpen(note.id),edit=(patch:NotePatch)=>onEdit(note.id,patch);
 return <article className="note-card paper-surface" data-note-id={note.id} data-order-state={orderState} data-order-draggable={onOrderStart?true:undefined} onPointerDown={onOrderStart} onDragStart={onOrderStart?e=>e.preventDefault():undefined} onClick={e=>{if(!locked&&e.target instanceof Element&&!e.target.closest('button,a,input,select,textarea,label,[contenteditable=true]'))open()}} data-color={note.color} data-paper-style={note.paperStyle??"plain"} data-pinned={note.pinned||undefined} role="article" aria-label={titleOf(note)}>
  {orderGrip}{note.pinned&&<span className="paper-pin-decoration" aria-hidden="true"/>}
  {src&&<button type="button" className="card-image" aria-label={'Mở '+titleOf(note)} onClick={open}><img src={src} alt={firstImage.name} loading="lazy" decoding="async"/></button>}
  <div className="card-main">
   <div className="card-head"><button type="button" className="card-title" onClick={open}>{note.title.trim()|| (note.content||note.items.length||note.drawing.length?'':'Ghi chú mới')||titleOf(note)}</button>
   <div className="card-head-actions">{!note.trashedAt&&<IconButton icon="pin" label={note.pinned?'Bỏ ghim':'Ghim'} pressed={note.pinned} disabled={locked} onClick={()=>edit({pinned:!note.pinned})} className={'card-pin '+(note.pinned?'is-pinned':'')}/>}</div></div>
   {assigned.length>0&&<div className="card-labels">{assigned.map(l=><span key={l.id} className="label-chip">{l.name}</span>)}</div>}
   {note.kind==='drawing'&&<button type="button" className="card-drawing" aria-label="Mở bản vẽ" onClick={open}>{note.drawing.length?<DrawingPreview strokes={note.drawing}/>:<span className="card-empty-drawing"><Icon name="draw"/> Bản vẽ trống</span>}</button>}
   {note.content.trim()&&<button type="button" className="card-content" onClick={open}>{note.content}</button>}
   {note.kind==='checklist'&&<div className="card-checklist">
    {note.items.slice(0,5).map(item=><label key={item.id} className={'card-check-item '+(item.done?'checked':'')}><input type="checkbox" checked={item.done} disabled={!!note.trashedAt||locked} onChange={e=>edit({items:note.items.map(i=>i.id===item.id?{...i,done:e.target.checked}:i)})}/><span>{item.text||'Mục trống'}</span></label>)}
    {note.items.length>5&&<button className="text-btn tiny" type="button" onClick={open}>+ {note.items.length-5} mục nữa</button>}
    {!note.items.length&&<button className="card-content muted" type="button" onClick={open}>Thêm việc cần làm…</button>}
   </div>}
   {note.remindAt&&<span className={'date-chip '+(due?'due':'')}><Icon name="clock" width="15" height="15"/>{due?'Đến hạn · ':''}{formatDate(note.remindAt)}</span>}
   <footer className="card-footer"><span className="card-date" title={formatDate(note.updatedAt)}>{formatDay(note.updatedAt)}{status==='saving'?' · Đang lưu…':status==='error'||status==='conflict'?' · Chưa lưu':''}</span>
    <div className="card-tools">{note.trashedAt?<><IconButton icon="restore" label="Khôi phục ghi chú" disabled={locked} onClick={()=>edit({trashedAt:null})}/><IconButton icon="trash" label="Xóa vĩnh viễn" disabled={locked} onClick={()=>onDelete(note)}/></>:<><IconButton icon="edit" label="Chỉnh sửa ghi chú" className="card-edit" onClick={open}/><IconButton icon="archive" label={note.archived?'Bỏ lưu trữ':'Lưu trữ'} disabled={locked} onClick={()=>edit({archived:!note.archived,pinned:false})}/><IconButton icon="trash" label="Chuyển vào thùng rác" disabled={locked} onClick={()=>edit({trashedAt:new Date().toISOString(),pinned:false})}/></>}</div>
   </footer>
  </div>
 </article>
});
export function ChecklistEditor({items,onChange,disabled,pendingItem,onPendingItemChange}:{items:Item[];onChange:(items:Item[])=>void;disabled:boolean;pendingItem?:string;onPendingItemChange?:(value:string)=>void}){
 const [localText,setLocalText]=useState('');const pendingInput=useRef<HTMLInputElement>(null);
 const newText=pendingItem??localText,setNewText=onPendingItemChange??setLocalText;
 const update=(id:string,patch:Partial<Item>)=>onChange(items.map(i=>i.id===id?{...i,...patch}:i));
 const move=(index:number,direction:-1|1)=>{const next=[...items],to=index+direction;if(to<0||to>=items.length)return;[next[index],next[to]]=[next[to],next[index]];onChange(next)};
 const add=()=>{if(disabled||items.length>=300||!newText.trim())return;onChange([...items,{id:newId(),text:newText.trim(),done:false}]);setNewText('');pendingInput.current?.focus()};
 return <div className="checklist-editor">
  <div className="checklist-progress"><span>{items.filter(i=>i.done).length}/{items.length} hoàn thành</span><span className="checklist-track"><span style={{width:items.length?100*items.filter(i=>i.done).length/items.length+'%':'0%'}}/></span></div>
  {items.map((item,index)=><div className={'checklist-row '+(item.done?'checked':'')} key={item.id}>
   <input type="checkbox" aria-label={'Hoàn thành mục '+(index+1)} disabled={disabled} checked={item.done} onChange={e=>update(item.id,{done:e.target.checked})}/>
   <input type="text" aria-label={'Nội dung mục '+(index+1)} maxLength={2000} placeholder="Việc cần làm" value={item.text} disabled={disabled} onChange={e=>update(item.id,{text:e.target.value})}/>
   {!disabled&&<div className="checklist-row-tools"><IconButton icon="chevronUp" label={'Di chuyển mục '+(index+1)+' lên'} disabled={!index} onClick={()=>move(index,-1)}/><IconButton icon="chevronDown" label={'Di chuyển mục '+(index+1)+' xuống'} disabled={index===items.length-1} onClick={()=>move(index,1)}/><IconButton icon="close" label={'Xóa mục '+(index+1)} onClick={()=>onChange(items.filter(i=>i.id!==item.id))}/></div>}
  </div>)}
  {!disabled&&items.length<300&&<form className="add-checklist-item" onSubmit={e=>{e.preventDefault();add()}}><Icon name="plus"/><input ref={pendingInput} aria-label="Thêm một mục" placeholder="Thêm một mục…" maxLength={2000} value={newText} onChange={e=>setNewText(e.target.value)}/><button className="quiet-btn" type="submit" disabled={!newText.trim()}>Thêm</button></form>}
 </div>
}
export function ReminderPicker({value,onChange}:{value:string|null;onChange:(value:string|null)=>void}){
 const [draft,setDraft]=useState(toLocalDateTime(value));
 useEffect(()=>setDraft(toLocalDateTime(value)),[value]);
 return <div className="reminder-picker"><label>Ngày và giờ<input type="datetime-local" value={draft} onChange={e=>setDraft(e.target.value)}/></label><div className="quick-reminder"><button type="button" className="quiet-btn" onClick={()=>{const date=new Date();date.setDate(date.getDate()+1);date.setHours(9,0,0,0);setDraft(toLocalDateTime(date.toISOString()))}}>Ngày mai, 9:00</button></div><div className="dialog-actions"><button type="button" className="text-btn" onClick={()=>onChange(null)} disabled={!value}>Bỏ nhắc</button><button type="button" className="primary-btn" disabled={!draft||!Number.isFinite(Date.parse(draft))} onClick={()=>onChange(new Date(draft).toISOString())}>Đặt nhắc</button></div><small className="muted">Lời nhắc xuất hiện trong ứng dụng. Nếu thiết bị hỗ trợ, bạn có thể bật thông báo trong Cài đặt.</small></div>
}
type DraftMode={saving:boolean;canSave:boolean;warning:string;onSave:()=>void;onDiscard:()=>void;pendingItem:string;onPendingItemChange:(value:string)=>void};
export function NoteEditor({note,labels,status,onEdit,onClose,onRetry,onAttach,onDetach,onDelete,attachmentBusy,onManageLabels,operationError,onClearError,draftMode}:{note:Note;labels:Label[];status?:{state:SaveState;error?:string};onEdit:(patch:NotePatch,immediate?:boolean)=>void;onClose:()=>void;onRetry:(choice:'retry'|'overwrite'|'server')=>void;onAttach:(file:File)=>Promise<void>;onDetach:(id:string)=>void;onDelete:()=>void;attachmentBusy:boolean;onManageLabels:()=>void;operationError?:string;onClearError:()=>void;draftMode?:DraftMode}){
 const upload=useRef<HTMLInputElement>(null),[panel,setPanel]=useState<'color'|'labels'|'reminder'|null>(null),[preview,setPreview]=useState<string|null>(null);
 const disabled=!!note.trashedAt||attachmentBusy||!!draftMode?.saving;
 const toggle=(which:typeof panel)=>setPanel(panel===which?null:which);
 const options:Record<NoteKind,{title:string;icon:IconName}>={text:{title:'Ghi chú',icon:'note'},checklist:{title:'Danh sách',icon:'checklist'},drawing:{title:'Bản vẽ',icon:'draw'}};
 const changeKind=(kind:NoteKind)=>{if(note.kind!==kind)onEdit({kind})};
 return <Dialog label={draftMode?"Ghi chú mới":"Chỉnh sửa ghi chú"} onClose={onClose} className="note-editor-dialog"><div className="editor paper-surface" data-color={note.color} data-paper-style={note.paperStyle??"plain"} data-pinned={note.pinned||undefined}>
  {note.pinned&&<span className="paper-pin-decoration" aria-hidden="true"/>}
  <header className="editor-top"><span className="editor-kind"><Icon name={options[note.kind].icon}/>{options[note.kind].title}</span><div className="editor-top-actions">{(status?.state==='saving'||draftMode?.saving)&&<span role="status" className="muted tiny">Đang lưu…</span>}{!note.trashedAt&&<IconButton icon="pin" label={note.pinned?'Bỏ ghim':'Ghim'} pressed={note.pinned} disabled={disabled} onClick={()=>onEdit({pinned:!note.pinned},true)} className={note.pinned?'is-pinned':''}/>}<IconButton icon="close" label="Đóng ghi chú" disabled={draftMode?.saving} onClick={onClose}/></div></header>

  {draftMode&&<div className="editor-notice" role="status">{draftMode.warning||'Bản nháp trên thiết bị · Bấm Xong để lưu; mở lại để thêm ảnh.'}</div>}
  {operationError&&<div className="global-error editor-operation-error" role="alert"><Icon name="alert"/><span>{operationError}</span><IconButton icon="close" label="Đóng thông báo lỗi" onClick={onClearError}/></div>}
  {note.trashedAt&&<div className="editor-notice">Ghi chú đang ở thùng rác. Khôi phục để chỉnh sửa.</div>}
  {note.archived&&!note.trashedAt&&<div className="editor-notice">Ghi chú đã lưu trữ.</div>}
  {status&&(status.state==='error'||status.state==='conflict')&&<div role="alert" className="save-error"><Icon name="alert"/><div><strong>{status.state==='conflict'?'Có thay đổi ở nơi khác':'Chưa lưu được ghi chú'}</strong><p>{status.error} Bản nháp của bạn vẫn được giữ.</p><div className="error-actions">{status.state==='conflict'?<><button type="button" className="quiet-btn" onClick={()=>onRetry('overwrite')}>Giữ bản nháp của tôi</button><button type="button" className="text-btn" onClick={()=>{if(confirm('Bỏ thay đổi chưa lưu và dùng bản máy chủ?'))onRetry('server')}}>Dùng bản máy chủ</button></>:<button type="button" className="quiet-btn" onClick={()=>onRetry('retry')}>Thử lưu lại</button>}</div></div></div>}
  {!note.trashedAt&&<div className="kind-switch" role="group" aria-label="Loại ghi chú">{(Object.entries(options) as [NoteKind,{title:string;icon:IconName}][]).map(([kind,value])=><button key={kind} type="button" aria-pressed={note.kind===kind} disabled={disabled} onClick={()=>changeKind(kind)}><Icon name={value.icon} width="18" height="18"/>{value.title}</button>)}</div>}
  <div className="editor-body">
   <input className="editor-title" aria-label="Tiêu đề ghi chú" placeholder="Tiêu đề" value={note.title} maxLength={200} disabled={disabled} onChange={e=>onEdit({title:e.target.value})} autoFocus/>
   <textarea className={'editor-content '+(note.kind==='text'?'long':'short')} aria-label="Nội dung ghi chú" placeholder={note.kind==='text'?'Ghi điều bạn muốn nhớ…':'Thêm một vài dòng nếu muốn…'} value={note.content} maxLength={100000} disabled={disabled} onChange={e=>onEdit({content:e.target.value})}/>
   {note.kind==='checklist'&&<ChecklistEditor items={note.items} onChange={items=>onEdit({items})} disabled={disabled} pendingItem={draftMode?.pendingItem} onPendingItemChange={draftMode?.onPendingItemChange}/>}
   {note.kind==='drawing'&&<DrawingEditor strokes={note.drawing} onChange={drawing=>onEdit({drawing})} disabled={disabled}/>}
   {note.attachments.length>0&&<div className="editor-attachments">{note.attachments.map(a=>{const src=attachmentPath(a.url);return <figure key={a.id}><button type="button" className="attachment-view" aria-label={'Xem '+a.name} disabled={!src} onClick={()=>setPreview(src??null)}>{src&&<img src={src} alt={a.name}/>}</button><figcaption>{a.name}{!disabled&&<IconButton icon="close" label={'Xóa ảnh '+a.name} onClick={()=>{if(confirm('Xóa ảnh này khỏi ghi chú?'))onDetach(a.id)}}/>}</figcaption></figure>})}</div>}
   {note.remindAt&&<span className={'date-chip '+(isDue(note)?'due':'')}><Icon name="clock" width="15" height="15"/>{formatDate(note.remindAt)}</span>}
   {note.labels.length>0&&<div className="card-labels">{labels.filter(l=>note.labels.includes(l.id)).map(l=><span className="label-chip" key={l.id}>{l.name}</span>)}</div>}
  </div>
  {!disabled&&panel==='color'&&<div className="editor-panel" aria-label="Chọn kiểu giấy và màu"><div className="panel-title">Kiểu giấy <button type="button" className="text-btn" onClick={()=>setPanel(null)}>Xong</button></div><div className="paper-picker">{paperStyles.map(paper=><button type="button" key={paper} aria-label={paperNames[paper]} aria-pressed={(note.paperStyle??'plain')===paper} onClick={()=>onEdit({paperStyle:paper,color:paperColors[paper].includes(note.color)?note.color:'default'},true)}><span className="paper-sample paper-surface" data-paper-style={paper} data-color="default"><i/><i/></span><span>{paperNames[paper]}</span></button>)}</div><div className="panel-title palette-head">Màu giấy</div><div className="note-palette">{paperColors[note.paperStyle??'plain'].map(c=><button key={c} className="note-swatch paper-surface" data-paper-style={note.paperStyle??'plain'} data-color={c} type="button" aria-label={colorNames[c]} title={colorNames[c]} aria-pressed={note.color===c} onClick={()=>onEdit({color:c},true)}>{note.color===c&&<Icon name="check" width="20" height="20"/>}</button>)}</div></div>}
  {!disabled&&panel==='labels'&&<div className="editor-panel"><div className="panel-title">Nhãn <button type="button" className="text-btn" onClick={()=>setPanel(null)}>Xong</button></div><div className="editor-label-options">{labels.map(l=><label key={l.id}><input type="checkbox" checked={note.labels.includes(l.id)} onChange={e=>onEdit({labels:e.target.checked?[...note.labels,l.id]:note.labels.filter(id=>id!==l.id)},true)}/>{l.name}</label>)}{!labels.length&&<p className="muted tiny">Bạn chưa có nhãn nào.</p>}</div><button type="button" className="text-btn" onClick={onManageLabels}><Icon name="plus" width="16" height="16"/> Quản lý nhãn</button></div>}
  {!disabled&&panel==='reminder'&&<div className="editor-panel"><ReminderPicker value={note.remindAt} onChange={remindAt=>{onEdit({remindAt},true);setPanel(null)}}/></div>}
  <footer className="editor-footer">{note.trashedAt?<div className="editor-tools"><button type="button" className="quiet-btn" onClick={()=>onEdit({trashedAt:null},true)}><Icon name="restore"/> Khôi phục</button><button type="button" className="text-btn danger" onClick={onDelete}><Icon name="trash"/> Xóa vĩnh viễn</button></div>:<div className="editor-tools">
   <IconButton icon="palette" label="Kiểu giấy và màu" pressed={panel==='color'} disabled={disabled} onClick={()=>toggle('color')}/>
   <IconButton icon="tag" label="Gắn nhãn" pressed={panel==='labels'} disabled={disabled} onClick={()=>toggle('labels')}/>
   <IconButton icon="clock" label="Nhắc việc" pressed={panel==='reminder'} disabled={disabled} onClick={()=>toggle('reminder')}/>
   <IconButton icon="image" label={draftMode?"Lưu ghi chú trước để thêm ảnh":"Thêm ảnh"} disabled={!!draftMode||disabled||note.attachments.length>=5} onClick={()=>upload.current?.click()}/>
   <input hidden ref={upload} type="file" accept="image/*,.heic,.heif,.avif" onChange={e=>{const input=e.currentTarget,file=input.files?.[0];if(file)void onAttach(file).finally(()=>{input.value=''})}}/>
   {!draftMode&&<><IconButton icon="archive" label={note.archived?'Bỏ lưu trữ':'Lưu trữ'} disabled={disabled} onClick={()=>{onEdit({archived:!note.archived,pinned:false},true);onClose()}}/>
   <IconButton icon="trash" label="Chuyển vào thùng rác" disabled={disabled} onClick={()=>{onEdit({trashedAt:new Date().toISOString(),pinned:false},true);onClose()}}/></>}
   {draftMode&&<IconButton icon="trash" label="Bỏ bản nháp" disabled={disabled} onClick={draftMode.onDiscard}/>}
  </div>}
   <button type="button" className="primary-btn editor-done" disabled={draftMode&&(draftMode.saving||!draftMode.canSave)} onClick={draftMode?draftMode.onSave:onClose}>{draftMode?.saving?'Đang lưu…':draftMode?'Xong':attachmentBusy?'Đang xử lý ảnh…':'Xong'}</button>
  </footer>
  {preview&&<div className="image-lightbox" role="dialog" aria-label="Ảnh đính kèm"><IconButton icon="close" label="Đóng ảnh" onClick={()=>setPreview(null)}/><img src={preview} alt="Ảnh đính kèm"/><a className="quiet-btn" href={preview} download>Tải ảnh</a></div>}
 </div></Dialog>
}
export function LabelsDialog({labels,busy,error,onCreate,onRename,onDelete,onClose}:{labels:Label[];busy:boolean;error:string;onCreate:(name:string)=>Promise<boolean>;onRename:(id:string,name:string)=>Promise<boolean>;onDelete:(id:string)=>Promise<boolean>;onClose:()=>void}){
 const [name,setName]=useState(''),[editing,setEditing]=useState<string|null>(null),[rename,setRename]=useState(''),[deleting,setDeleting]=useState<string|null>(null);
 return <Dialog label="Quản lý nhãn" onClose={onClose} className="labels-dialog"><header className="dialog-header"><div><h2>Quản lý nhãn</h2><p className="muted">Sắp xếp các ghi chú theo chủ đề của bạn.</p></div><IconButton icon="close" label="Đóng quản lý nhãn" onClick={onClose}/></header>
  <form className="label-create" onSubmit={async e=>{e.preventDefault();if(name.trim()&&await onCreate(name.trim()))setName('')}}><input aria-label="Tên nhãn mới" placeholder="Nhãn mới" maxLength={60} value={name} onChange={e=>setName(e.target.value)} disabled={busy}/><button className="primary-btn" type="submit" disabled={busy||!name.trim()}><Icon name="plus"/> Thêm</button></form>
  {error&&<p role="alert" className="error-message">{error}</p>}
  <div className="label-manage-list">{labels.map(l=><div className="label-manage-row" key={l.id}><Icon name="tag"/>{deleting===l.id?<div className="label-delete-inline"><strong>Xóa nhãn “{l.name}”?</strong><small>Tất cả ghi chú vẫn được giữ.</small><div><button type="button" className="quiet-btn" disabled={busy} onClick={()=>setDeleting(null)}>Hủy</button><button autoFocus type="button" className="label-delete-action" disabled={busy} onClick={async()=>{if(await onDelete(l.id))setDeleting(null)}}>{busy?'Đang xóa…':'Xóa nhãn'}</button></div></div>:editing===l.id?<form onSubmit={async e=>{e.preventDefault();if(rename.trim()&&await onRename(l.id,rename.trim()))setEditing(null)}}><input aria-label="Tên nhãn" autoFocus value={rename} maxLength={60} onChange={e=>setRename(e.target.value)}/><button className="icon-btn" type="submit" disabled={busy||!rename.trim()} aria-label="Lưu tên nhãn"><Icon name="check"/></button><IconButton icon="close" label="Hủy đổi tên" onClick={()=>setEditing(null)}/></form>:<><span>{l.name}</span><IconButton icon="edit" label={'Đổi tên '+l.name} disabled={busy} onClick={()=>{setDeleting(null);setEditing(l.id);setRename(l.name)}}/><IconButton icon="trash" label={'Xóa nhãn '+l.name} disabled={busy} onClick={()=>{setEditing(null);setDeleting(l.id)}}/></>}</div>)}</div>
 </Dialog>
}
