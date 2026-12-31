import {useCallback,useDeferredValue,useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {createRoot} from 'react-dom/client';
import {api,noteApi,ApiError} from './api';
import {NoteStore} from './note-store';
import {Brand,Icon,EmptyArt,type IconName} from './icons';
import {AuthScreen,NoteCard,NoteEditor,Dialog,IconButton,LabelsDialog} from './components';
import {compressImage} from './images';
import {useNoteReorder} from './note-reorder';
import {getPushStatus,enablePush,disablePush,disablePushOnLogout,type PushStatus} from './push-client';
import {PaletteSettings} from './PaletteSettings';
import {paletteTokens,paletteTokenNames} from './palette';
import {defaultPalette,validatePalettePreference,paletteSeed,type PalettePreference} from './palette-preference';
import {hasDraftContent,makeDraft,noteForDraft,patchDraft,prepareDraft,readDraft,writeDraft,type LocalDraft} from './local-draft';
import {visibleNotes,makeNoteSearch,isDue,titleOf,moveNoteOrder,type User,type NoteKind,type NoteView,type Note,type NotePatch,type NotePayload} from './model';
import './style.css';
import './app-themes.css';
import './app-themes-bento.css';
import './app-themes-origami.css';
import './mobile-compact.css';
import './palette-settings.css';
import './workspace-polish.css';

type Theme='light'|'dark'|'system';
const appStyles={sketch:'Sketch Atelier',washi:'Washi Desk',bento:'Bento Studio',origami:'Origami Fold'} as const;
type AppStyle=keyof typeof appStyles;
const readPreference=<T extends string>(key:string,allowed:readonly T[],fallback:T):T=>{try{const value=localStorage.getItem(key);return allowed.includes(value as T)?value as T:fallback}catch{return fallback}};
const savePreference=(key:string,value:string)=>{try{localStorage.setItem(key,value)}catch{}};
const errorText=(error:unknown)=>error instanceof Error?error.message:'Không thể thực hiện thao tác. Hãy thử lại.';
const initialTheme=readPreference('hepi-note-theme',['light','dark','system'] as const,'system');
const themeOptions:Record<Theme,{label:string;icon:IconName}>={light:{label:'Sáng',icon:'sun'},dark:{label:'Tối',icon:'moon'},system:{label:'Theo máy',icon:'system'}};
const navs:{view:NoteView;label:string;icon:IconName}[]=[{view:'notes',label:'Ghi chú',icon:'note'},{view:'reminders',label:'Nhắc việc',icon:'clock'},{view:'archive',label:'Lưu trữ',icon:'archive'},{view:'trash',label:'Thùng rác',icon:'trash'}];
const sameView=(a:NoteView,b:NoteView)=>typeof a==='string'?a===b:typeof b==='object'&&a.label===b.label;
const chosenKind:Record<NoteKind,{icon:IconName;name:string}>={text:{icon:'note',name:'Ghi chú'},checklist:{icon:'checklist',name:'Danh sách'},drawing:{icon:'draw',name:'Bản vẽ'}};
const store=new NoteStore(noteApi);
const editCard=(id:string,patch:NotePatch)=>store.edit(id,patch,true);
const CARD_PAGE=60;

function App(){
 const [user,setUser]=useState<User|null>(null),[checking,setChecking]=useState(true),[sessionError,setSessionError]=useState(''),[authBusy,setAuthBusy]=useState(false),[authError,setAuthError]=useState('');
 const snapshot=useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot);
 const {notes,labels,status,order}=snapshot;
 const [orderBusy,setOrderBusy]=useState(false),[deleteLabelId,setDeleteLabelId]=useState<string|null>(null);const orderingRef=useRef(false);
 const [mobile,setMobile]=useState(()=>matchMedia('(max-width:760px)').matches);
 useLayoutEffect(()=>{const media=matchMedia('(max-width:760px)');const update=()=>setMobile(media.matches);update();media.addEventListener('change',update);return()=>media.removeEventListener('change',update)},[]);
 const [view,setView]=useState<NoteView>('notes'),[query,setQuery]=useState(''),[editorId,setEditorId]=useState<string|null>(null),[drawer,setDrawer]=useState(false),[settings,setSettings]=useState(false),[labelDialog,setLabelDialog]=useState(false);
 useEffect(()=>{setDeleteLabelId(null);setLabelError('')},[view]);
 const [draft,setDraft]=useState<LocalDraft|null>(null),[draftOpen,setDraftOpen]=useState(false),[draftWarning,setDraftWarning]=useState('');
 const draftRef=useRef<LocalDraft|null>(null),draftOwner=useRef<string|null>(null),draftStorageOk=useRef(true);
 const deferredQuery=useDeferredValue(query);
 const [cardWindow,setCardWindow]=useState({key:'',pinned:CARD_PAGE,rest:CARD_PAGE});
 const [appStyle,setAppStyle]=useState<AppStyle>(()=>readPreference('hepi-note-app-style',Object.keys(appStyles) as AppStyle[],'sketch'));
 const [palette,setPalette]=useState<PalettePreference>(()=>{try{return validatePalettePreference(JSON.parse(localStorage.getItem('hepi-note-palette')??'null'))}catch{return defaultPalette()}});
 const [resolvedDark,setResolvedDark]=useState(()=>initialTheme==='dark'||(initialTheme==='system'&&matchMedia('(prefers-color-scheme: dark)').matches));
 const [pushStatus,setPushStatus]=useState<PushStatus|null>(null),[pushBusy,setPushBusy]=useState(false);
 const [theme,setTheme]=useState<Theme>(initialTheme),[layout,setLayout]=useState<'grid'|'list'>(()=>readPreference('hepi-note-layout',['grid','list'] as const,'grid'));
 const [globalError,setGlobalError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(false),[loadFailed,setLoadFailed]=useState(false),[creating,setCreating]=useState(false),[labelBusy,setLabelBusy]=useState(false),[labelError,setLabelError]=useState(''),[attachmentBusy,setAttachmentBusy]=useState<string|null>(null),[backupBusy,setBackupBusy]=useState(false);
 const [now,setNow]=useState(Date.now());
 const generation=useRef(0),createRef=useRef(false),busyAttachment=useRef(false),activeUser=useRef<User|null>(null),file=useRef<HTMLInputElement>(null);
 const shellRef=useRef<HTMLDivElement>(null),topbarRef=useRef<HTMLElement>(null),sidebarRef=useRef<HTMLElement>(null);
 const flash=(message:string)=>{setNotice(message)};
 // Header height may change with system text size, orientation or installed
 // safe-area padding. Reserve its actual measured space, not a fixed guess.
 useLayoutEffect(()=>{
  const shell=shellRef.current,header=topbarRef.current;if(!shell||!header)return;
  const measure=()=>{const height=Math.ceil(header.getBoundingClientRect().height);if(height>0&&shell.style.getPropertyValue('--measured-header')!==height+'px')shell.style.setProperty('--measured-header',height+'px')};
  const visual=window.visualViewport;
  const trackKeyboard=()=>{
   // Pinch zoom is not a keyboard. Chrome's resizes-content mode already
   // adjusts dvh; Safari-like visual-only resizing needs the visible sheet bounds.
   const keyboard=!!visual&&visual.scale===1&&matchMedia('(max-width:760px)').matches&&window.innerHeight-visual.height>90;
   if(keyboard&&visual){shell.dataset.keyboard='true';shell.style.setProperty('--visible-height',Math.floor(visual.height)+'px');shell.style.setProperty('--visible-top',Math.max(0,Math.floor(visual.offsetTop))+'px')}
   else{delete shell.dataset.keyboard;shell.style.removeProperty('--visible-height');shell.style.removeProperty('--visible-top')}
  };
  measure();trackKeyboard();
  window.addEventListener('resize',measure);window.addEventListener('resize',trackKeyboard);
  visual?.addEventListener('resize',trackKeyboard);visual?.addEventListener('scroll',trackKeyboard);
  const ro=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measure);ro?.observe(header);
  return()=>{ro?.disconnect();window.removeEventListener('resize',measure);window.removeEventListener('resize',trackKeyboard);visual?.removeEventListener('resize',trackKeyboard);visual?.removeEventListener('scroll',trackKeyboard)};
 },[user?.id,checking]);
 // Mobile navigation is modal in practice. Trap keyboard focus while open,
 // keep Escape and a visible close control, and restore the opening button.
 useEffect(()=>{
  if(!drawer)return;
  const panel=sidebarRef.current,previous=document.activeElement;
  if(!panel)return;
  const media=matchMedia('(max-width:760px)');
  const items=()=>[...panel.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),[tabindex="0"]')].filter(el=>el.getClientRects().length>0);
  const focusTimer=requestAnimationFrame(()=>items()[0]?.focus());
  const onKey=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){event.preventDefault();setDrawer(false);return}
   if(event.key!=='Tab')return;
   const targets=items(),first=targets[0],last=targets.at(-1);
   if(!first||!last){event.preventDefault();return}
   const current=document.activeElement;
   if(event.shiftKey&&(current===first||!panel.contains(current))){event.preventDefault();last.focus()}
   else if(!event.shiftKey&&(current===last||!panel.contains(current))){event.preventDefault();first.focus()}
  };
  const onResize=()=>{if(!media.matches)setDrawer(false)};
  document.addEventListener('keydown',onKey);media.addEventListener('change',onResize);
  return()=>{cancelAnimationFrame(focusTimer);document.removeEventListener('keydown',onKey);media.removeEventListener('change',onResize);
   requestAnimationFrame(()=>{if(previous instanceof HTMLElement&&previous.isConnected&&previous.getClientRects().length&&!document.querySelector('dialog[open]'))previous.focus()})}
 },[drawer]);
 useEffect(()=>{if(!notice)return;const timeout=setTimeout(()=>setNotice(''),3000);return()=>clearTimeout(timeout)},[notice]);
 useLayoutEffect(()=>{
  const media=window.matchMedia('(prefers-color-scheme: dark)'),root=document.documentElement;
  const apply=()=>{
   const dark=theme==='dark'||(theme==='system'&&media.matches);
   root.dataset.theme=dark?'dark':'light';root.dataset.appStyle=appStyle;
   for(const key of paletteTokenNames)root.style.removeProperty(key);
   const seed=paletteSeed(palette);
   if(seed){for(const [key,value] of Object.entries(paletteTokens(seed,dark)))root.style.setProperty(key,value);root.dataset.appPalette='custom'}
   else delete root.dataset.appPalette;
   setResolvedDark(dark);
   document.querySelector('meta[name="theme-color"]')?.setAttribute('content',getComputedStyle(root).getPropertyValue('--bg').trim());
  };
  apply();media.addEventListener('change',apply);
  savePreference('hepi-note-theme',theme);savePreference('hepi-note-app-style',appStyle);savePreference('hepi-note-palette',JSON.stringify(palette));
  return()=>media.removeEventListener('change',apply);
 },[theme,appStyle,palette]);
 useEffect(()=>{savePreference('hepi-note-layout',layout)},[layout]);
 useEffect(()=>{if(!settings||!user)return;let active=true;setPushStatus(null);void getPushStatus().then(result=>{if(active)setPushStatus(result)});return()=>{active=false}},[settings,user?.id]);
 const changePush=async()=>{if(pushBusy||!pushStatus?.available)return;setPushBusy(true);try{const result=await (pushStatus.enabled?disablePush():enablePush());setPushStatus(result)}finally{setPushBusy(false)}};
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),60_000);return()=>clearInterval(id)},[]);
 useEffect(()=>{const warn=(event:BeforeUnloadEvent)=>{if(store.getSnapshot().unsaved||busyAttachment.current||createRef.current||(!draftStorageOk.current&&hasDraftContent(draftRef.current))){event.preventDefault();event.returnValue=''}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[]);
 const installSession=async(next:User)=>{
  const current=++generation.current;
  activeUser.current=next;setUser(next);setLoading(true);setLoadFailed(false);setGlobalError('');setView('notes');setQuery('');setEditorId(null);resetDraftMemory();store.reset();
  try{const payload=await noteApi.load();if(current===generation.current){store.reset(payload);setLoadFailed(false)}}
  catch(error){if(current===generation.current){setLoadFailed(true);setGlobalError(errorText(error))}}
  finally{if(current===generation.current)setLoading(false)}
 };
 const checkSession=async()=>{
  setChecking(true);setSessionError('');
  try{const result=await noteApi.me();if(result.user)await installSession(result.user);}
  catch(error){if(!(error instanceof ApiError&&error.status===401))setSessionError(errorText(error));}
  finally{setChecking(false)}
 };
 useEffect(()=>{void checkSession()},[]);
 const authenticate=async(mode:'login'|'register',username:string,password:string)=>{
  if(authBusy)return;setAuthBusy(true);setAuthError('');
  try{const {user:next}=await noteApi.auth(mode,username,password);await installSession(next)}
  catch(error){setAuthError(error instanceof ApiError&&error.status===401?'Tên đăng nhập hoặc mật khẩu không đúng.':error instanceof ApiError&&error.status===409?'Tên đăng nhập đã được sử dụng.':errorText(error))}
  finally{setAuthBusy(false)}
 };
 const logOut=async()=>{
  if(backupBusy||busyAttachment.current||creating){setGlobalError('Đang xử lý dữ liệu. Hãy đợi một chút.');return}
  if(!draftStorageOk.current&&hasDraftContent(draftRef.current)&&!confirm('Bộ nhớ trình duyệt không lưu được bản nháp. Đăng xuất sẽ làm mất phần chưa lưu này. Tiếp tục?'))return;
  if(!await store.flushAll()&&!confirm('Một số thay đổi chưa được lưu. Đăng xuất và bỏ bản nháp chưa lưu?'))return;
  try{await disablePushOnLogout();await noteApi.logout();generation.current++;activeUser.current=null;store.reset();setUser(null);setLoadFailed(false);setPushStatus(null);setEditorId(null);resetDraftMemory();setDrawer(false);setSettings(false);setLabelDialog(false);setGlobalError('');setAuthError('')}
  catch(error){setGlobalError(errorText(error))}
 };
 const refresh=async()=>{
  if(loading)return;setLoading(true);setGlobalError('');const gen=generation.current;
  try{const payload=await noteApi.load();if(gen===generation.current){store.reconcile(payload);setLoadFailed(false)}}
  catch(error){if(gen===generation.current){setLoadFailed(true);setGlobalError(errorText(error))}}
  finally{if(gen===generation.current)setLoading(false)}
 };
 const navigate=(target:NoteView)=>{setView(target);setQuery('');setDrawer(false);window.scrollTo({top:0,behavior:'instant'})};
 const draftStorage=()=>{try{return window.localStorage}catch{return null}};
 const resetDraftMemory=()=>{
  draftRef.current=null;draftOwner.current=null;draftStorageOk.current=true;
  setDraft(null);setDraftOpen(false);setDraftWarning('');
 };
 const updateDraft=(next:LocalDraft|null)=>{
  const owner=activeUser.current?.id;if(!owner)return false;
  draftRef.current=next;draftOwner.current=owner;setDraft(next);
  const storage=draftStorage(),ok=!!storage&&writeDraft(storage,owner,next);
  draftStorageOk.current=ok;
  setDraftWarning(ok?'':'Không lưu được bản nháp trên thiết bị. Nội dung còn trong phiên hiện tại; hãy lưu trước khi tải lại.');
  return ok;
 };
 const create=(kind:NoteKind='text')=>{
  const owner=activeUser.current?.id;if(createRef.current||!owner)return;
  setGlobalError('');
  let next=draftOwner.current===owner?draftRef.current:null;
  if(draftOwner.current!==owner||draftStorageOk.current){
   const storage=draftStorage(),loaded=storage?readDraft(storage,owner):{draft:null,ok:false};
   if(loaded.ok){next=loaded.draft;setDraftWarning('')}
   else if(!next)setDraftWarning('Chưa đọc được bản nháp trên thiết bị. Hãy kiểm tra bộ nhớ trình duyệt.');
  }
  if(!hasDraftContent(next))next=makeDraft(kind,typeof view==='object'?view.label:undefined);
  draftRef.current=next;draftOwner.current=owner;setDraft(next);setEditorId(null);setDraftOpen(true);
 };
 const editDraft=(patch:NotePatch)=>{if(!createRef.current&&draftRef.current)updateDraft(patchDraft(draftRef.current,patch))};
 const editPendingItem=(pendingItem:string)=>{if(!createRef.current&&draftRef.current)updateDraft({...draftRef.current,pendingItem})};
 const closeEditor=()=>{
  if(draftOpen){
   if(createRef.current)return;
   setDraftOpen(false);
   if(hasDraftContent(draftRef.current)){
    if(updateDraft(draftRef.current))flash('Đã giữ bản nháp trên thiết bị');
    else flash('Bản nháp chỉ giữ trong phiên này');
   }else {updateDraft(null);setDraftWarning('')}
   setGlobalError('');return;
  }
  const id=editorId;setEditorId(null);if(id)void store.flush(id);
 };
 const discardDraft=()=>{
  const owner=activeUser.current?.id;if(createRef.current||!owner||!confirm('Bỏ bản nháp này? Nội dung chưa lưu sẽ mất.'))return;
  const storage=draftStorage();
  if(!storage||!writeDraft(storage,owner,null)){setGlobalError('Không xóa được bản nháp trên thiết bị. Hãy kiểm tra quyền lưu trữ rồi thử lại.');return}
  resetDraftMemory();setGlobalError('');flash('Đã bỏ bản nháp');
 };
 const saveDraft=async()=>{
  const owner=activeUser.current?.id,current=draftRef.current;
  if(createRef.current||!owner||!current||!hasDraftContent(current)||draftOwner.current!==owner)return;
  createRef.current=true;setCreating(true);setGlobalError('');const gen=generation.current;
  try{
   const input=prepareDraft(current,store.getSnapshot().labels.map(label=>label.id));
   const {note}=await noteApi.create(input);
   if(gen===generation.current&&activeUser.current?.id===owner){
    store.add(note);
    const cleared=updateDraft(null);setDraftOpen(false);setQuery('');
    if(typeof view==='string'&&view!=='notes'||typeof view==='object'&&!note.labels.includes(view.label))setView('notes');
    flash(cleared?'Đã lưu ghi chú':'Đã lưu ghi chú nhưng chưa dọn được bản nháp trong bộ nhớ trình duyệt');
   }
  }catch(error){if(gen===generation.current)setGlobalError(errorText(error))}
  finally{createRef.current=false;if(gen===generation.current)setCreating(false)}
 };
 const permanentDelete=useCallback(async(note:Note)=>{
  if(!note.trashedAt||!confirm('Xóa vĩnh viễn ghi chú "'+titleOf(note)+'"? Không thể khôi phục.'))return;
  const gen=generation.current,owner=activeUser.current?.id;
  if(!await store.flush(note.id)){if(gen===generation.current)setGlobalError('Chưa lưu được thay đổi. Hãy xử lý bản nháp trước.');return}
  if(gen!==generation.current||owner!==activeUser.current?.id)return;
  try{await noteApi.remove(note.id);if(gen===generation.current){store.remove(note.id);setEditorId(id=>id===note.id?null:id);setNotice('Đã xóa ghi chú')}}
  catch(error){if(gen===generation.current)setGlobalError(errorText(error))}
 },[]);
 const attachmentAction=async(id:string,action:()=>Promise<{note:Note}>)=>{
  if(busyAttachment.current||!activeUser.current)return;
  busyAttachment.current=true;setAttachmentBusy(id);setGlobalError('');const gen=generation.current;
  try{
   if(!await store.flush(id))throw new Error('Chưa lưu được ghi chú. Hãy xử lý thay đổi trước khi thêm hoặc xóa ảnh.');
   const {note}=await action();if(gen===generation.current){store.add(note);flash('Đã cập nhật ảnh')}
  }catch(error){if(gen===generation.current)setGlobalError(error instanceof ApiError&&error.code==='cloudinary_not_configured'?'Chưa cấu hình Cloudinary. Ghi chú của bạn vẫn được giữ; hãy cấu hình lưu trữ ảnh rồi thử lại.':errorText(error))}
  finally{busyAttachment.current=false;if(gen===generation.current)setAttachmentBusy(null)}
 };
 const labelAction=async(action:()=>Promise<void>)=>{
  if(labelBusy)return false;setLabelBusy(true);setLabelError('');const gen=generation.current;
  try{if(!await store.flushAll())throw new Error('Hãy xử lý thay đổi chưa lưu trước khi chỉnh sửa nhãn.');await action();if(gen!==generation.current)return false;const payload=await noteApi.load();if(gen!==generation.current)return false;store.reconcile(payload);return true}
  catch(error){if(gen===generation.current)setLabelError(errorText(error));return false}
  finally{if(gen===generation.current)setLabelBusy(false)}
 };
 const exportBackup=async()=>{
  if(backupBusy)return;setBackupBusy(true);setGlobalError('');
  try{if(!await store.flushAll())throw new Error('Hãy lưu mọi thay đổi trước khi xuất bản sao.');const backup=await api<unknown>('/backup');const blob=new Blob([JSON.stringify(backup)],{type:'application/json'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='hepi-note-'+new Date().toISOString().slice(0,10)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);flash('Đã xuất bản sao lưu')}
  catch(error){setGlobalError(error instanceof ApiError&&error.code==='cloudinary_not_configured'?'Không thể xuất các ảnh khi Cloudinary chưa được cấu hình. Bản sao không bị thiếu ảnh một cách âm thầm.':errorText(error))}
  finally{setBackupBusy(false)}
 };
 const importBackup=async(selected:File)=>{
  if(backupBusy)return;setBackupBusy(true);setGlobalError('');
  try{
   if(selected.size>32*1024*1024)throw new Error('Tệp sao lưu vượt quá 32 MB.');
   const backup=JSON.parse(await selected.text());
   if(backup?.format!=='hepi-note-backup'||backup.version!==1||!Array.isArray(backup.notes)||!Array.isArray(backup.labels)||!Array.isArray(backup.attachments))throw new Error('Không phải bản sao lưu Hepi Note hợp lệ.');
   if(!confirm('Nhập '+backup.notes.length+' ghi chú vào sổ tay? Nội dung hiện có không bị thay thế; các nhãn trùng tên sẽ được ghép.'))return;
   if(!await store.flushAll())throw new Error('Hãy lưu mọi thay đổi trước khi nhập bản sao.');
   const result=await api<NotePayload&{imported:{notes:number;labels:number;attachments:number}}>('/backup/import',{method:'POST',body:JSON.stringify(backup)});store.reconcile(result);flash('Đã nhập '+result.imported.notes+' ghi chú');setSettings(false);
  }catch(error){setGlobalError(error instanceof SyntaxError?'Tệp JSON không đọc được.':error instanceof ApiError&&error.code==='cloudinary_not_configured'?'Bản sao có ảnh nhưng chưa cấu hình Cloudinary. Chưa nhập dữ liệu; hãy cấu hình rồi thử lại.':errorText(error))}
  finally{setBackupBusy(false)}
 };
 const editor=draftOpen&&draft?noteForDraft(draft):notes.find(n=>n.id===editorId);
 // User-facing search runs only when its relevant inputs change.
 const searchIndex=useMemo(()=>makeNoteSearch(labels),[labels]);
 const visible=useMemo(()=>visibleNotes(notes,view,deferredQuery,labels,searchIndex,order),[notes,view,deferredQuery,labels,searchIndex,order]);
 const {pinned,rest}=useMemo(()=>{
  const pinned:Note[]=[],rest:Note[]=[];
  for(const note of visible)(note.pinned&&!note.archived&&!note.trashedAt?pinned:rest).push(note);
  return{pinned,rest};
 },[visible]);
 // Bound the initial card DOM only for large notebooks. Full search, sorting,
 // counts, export and all note data stay unchanged; each group is expandable.
 const cardsKey=JSON.stringify([typeof view==='string'?['view',view]:['label',view.label],deferredQuery]);
 useEffect(()=>{setCardWindow(prev=>prev.key===cardsKey?prev:{key:cardsKey,pinned:CARD_PAGE,rest:CARD_PAGE})},[cardsKey]);
 const pinnedLimit=cardWindow.key===cardsKey?cardWindow.pinned:CARD_PAGE;
 const restLimit=cardWindow.key===cardsKey?cardWindow.rest:CARD_PAGE;
 const moreCards=(group:'pinned'|'rest',items:Note[],limit:number,keyboard:boolean)=>{
  const next=items[limit];setCardWindow(previous=>{
   const base=previous.key===cardsKey?previous:{key:cardsKey,pinned:CARD_PAGE,rest:CARD_PAGE};
   return {...base,[group]:base[group]+CARD_PAGE};
  });
  if(keyboard&&next)requestAnimationFrame(()=>document.querySelector<HTMLElement>('[data-note-id="'+CSS.escape(next.id)+'"] .card-title')?.focus({preventScroll:true}));
 };
 const dueCount=notes.filter(note=>!note.trashedAt&&!note.archived&&isDue(note,now)).length;
 const activeLabel=typeof view==='object'?labels.find(l=>l.id===view.label):undefined;
 const title=typeof view==='object'?activeLabel?.name??'Nhãn':{notes:'Ghi chú của mình',reminders:'Nhắc việc',archive:'Đã lưu trữ',trash:'Thùng rác'}[view];
 const errors=Object.entries(status).filter(([,s])=>s.state==='error'||s.state==='conflict');
 useEffect(()=>{if(typeof view==='object'&&!labels.some(l=>l.id===view.label)&&!loading)setView('notes')},[labels,view,loading]);
 const canReorder=(view==='notes'||typeof view==='object')&&!query&&!loading&&!editorId&&!draftOpen&&!drawer&&(pinned.length>1||rest.length>1);
 const moveCard=async(sourceId:string,targetId:string)=>{
  if(orderingRef.current||!canReorder)return;
  const next=moveNoteOrder(store.getSnapshot().notes,store.getSnapshot().order,sourceId,targetId);if(!next)return;
  const previous=store.getSnapshot().order,gen=generation.current;
  orderingRef.current=true;setOrderBusy(true);setGlobalError('');store.setOrder(next);
  try{const result=await noteApi.reorder(sourceId,targetId);if(gen===generation.current){if(!Array.isArray(result.order))throw Error('Không nhận được thứ tự từ máy chủ.');store.setOrder(result.order);flash('Đã lưu thứ tự ghi chú')}}
  catch(error){if(gen===generation.current){store.setOrder(previous);setGlobalError('Chưa lưu được thứ tự. '+errorText(error))}}
  finally{orderingRef.current=false;if(gen===generation.current)setOrderBusy(false)}
 };
 const drag=useNoteReorder(canReorder&&!orderBusy,(source,target)=>void moveCard(source,target));
 const pinnedIds=pinned.slice(0,pinnedLimit).map(n=>n.id),restIds=rest.slice(0,restLimit).map(n=>n.id);
 const renderCard=(note:Note)=>{const ids=note.pinned?pinnedIds:restIds,draggable=canReorder&&attachmentBusy!==note.id&&ids.length>1;return <NoteCard key={note.id} note={note} labels={labels} status={status[note.id]?.state} locked={attachmentBusy===note.id} due={isDue(note,now)} onOpen={setEditorId} onEdit={editCard} onDelete={permanentDelete} orderGrip={draggable?drag.grip(note.id,ids,titleOf(note)):undefined} onOrderStart={draggable&&!orderBusy?e=>drag.start(e,note.id):undefined} orderState={drag.active?.source===note.id?'source':drag.active?.target===note.id?'target':undefined}/>};
 if(checking)return <main className="startup startup-loading" role="status" aria-live="polite"><Brand/><div className="startup-paper" aria-hidden="true"><span className="loading-ripple"/></div><p className="muted">Đang mở sổ tay…</p></main>;
 if(sessionError)return <main className="startup"><Brand/><p role="alert" className="error-message">{sessionError}</p><button type="button" className="primary-btn" onClick={()=>void checkSession()}><Icon name="refresh"/> Thử lại</button></main>;
 if(!user)return <AuthScreen busy={authBusy} error={authError} onSubmit={authenticate}/>;
 const searchBox=<div className="search-box"><Icon name="search"/><input type="search" aria-label="Tìm ghi chú" placeholder="Tìm ghi chú…" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<IconButton icon="close" label="Xóa tìm kiếm" onClick={()=>setQuery('')}/>}</div>;
 return <div ref={shellRef} className="app-shell" data-mobile-labels={view==='notes'||typeof view==='object'}>
  <a className="skip-link" href="#notes-main">Đến nội dung</a>
  <header ref={topbarRef} className="topbar">
   <button className="icon-btn menu-toggle" type="button" aria-label={drawer?'Đóng menu':'Mở menu'} aria-expanded={drawer} onClick={()=>setDrawer(!drawer)}><Icon name="menu"/></button>
   <Brand/>
   {!mobile&&searchBox}
   <div className="topbar-tools">{!mobile&&<IconButton icon="settings" label="Cài đặt" onClick={()=>setSettings(true)}/>}<button className="avatar" type="button" title={'Tài khoản '+user.username} aria-label="Tài khoản và cài đặt" onClick={()=>setSettings(true)}>{mobile?<span className="avatar-mark">{user.username.slice(0,1).toUpperCase()}</span>:user.username.slice(0,1).toUpperCase()}</button></div>
  </header>
  {drawer&&<button type="button" className="drawer-scrim" aria-hidden="true" tabIndex={-1} aria-label="Đóng menu" onClick={()=>setDrawer(false)}/>}
  <aside ref={sidebarRef} className={'sidebar '+(drawer?'drawer-open':'')} role={drawer?'dialog':undefined} aria-modal={drawer||undefined} aria-label={drawer?'Menu ghi chú':undefined}>
   {drawer&&<div className="drawer-close-row"><IconButton icon="close" label="Đóng menu" onClick={()=>setDrawer(false)}/></div>}
   <button type="button" className="sidebar-new" disabled={creating||loading||(loadFailed&&!notes.length)} onClick={()=>{setDrawer(false);void create()}}><Icon name="plus"/> Ghi chú mới</button>
   <nav aria-label="Điều hướng" className="sidebar-nav">{navs.map(item=><button type="button" key={String(item.view)} className={'nav-item '+(sameView(view,item.view)?'selected':'')} aria-current={sameView(view,item.view)?'page':undefined} onClick={()=>navigate(item.view)}><Icon name={item.icon}/><span>{item.label}</span>{item.view==='reminders'&&dueCount>0&&<small className="nav-count">{dueCount}</small>}</button>)}</nav>
   <div className="sidebar-divider"/>
   <div className="sidebar-label-head"><span>Nhãn</span><IconButton icon="plus" label="Tạo hoặc quản lý nhãn" onClick={()=>{setDrawer(false);setLabelDialog(true)}}/></div>
   <nav aria-label="Nhãn của bạn" className="sidebar-nav label-nav">{labels.map(l=><button type="button" key={l.id} className={'nav-item '+(sameView(view,{label:l.id})?'selected':'')} aria-current={sameView(view,{label:l.id})?'page':undefined} onClick={()=>navigate({label:l.id})}><Icon name="tag"/><span>{l.name}</span></button>)}{!labels.length&&<p className="sidebar-empty">Chưa có nhãn</p>}</nav>
   {labels.length>0&&<button className="manage-labels text-btn" type="button" onClick={()=>{setDrawer(false);setLabelDialog(true)}}>Quản lý nhãn</button>}
   <div className="sidebar-bottom"><span className="paper-mark"><Icon name="spark"/></span><span>Ghi lại.<br/><em>Nhẹ nhàng thôi.</em></span><button className="icon-btn" type="button" aria-label="Cài đặt" onClick={()=>{setDrawer(false);setSettings(true)}}><Icon name="settings"/></button></div>
  </aside>
  <main id="notes-main" className="notes-main" tabIndex={-1} aria-busy={loading||query!==deferredQuery}>
   {mobile&&<div className="mobile-workspace-controls">{searchBox}
   {(view==='notes'||typeof view==='object')&&<div className="mobile-label-filters"><nav aria-label="Lọc theo nhãn" className="mobile-label-scroll"><button type="button" className="mobile-label-chip" aria-pressed={view==='notes'} onClick={()=>{setView('notes');window.scrollTo(0,0)}}>Tất cả</button>{labels.map(label=><button type="button" className="mobile-label-chip" key={label.id} aria-pressed={typeof view==='object'&&view.label===label.id} onClick={()=>{setView({label:label.id});window.scrollTo(0,0)}}>{label.name}</button>)}</nav><IconButton icon="plus" label="Quản lý nhãn" className="mobile-label-add" onClick={()=>setLabelDialog(true)}/></div>}
   </div>}
   <section className="page-heading"><div><h1>{title}</h1>{!(loading&&!notes.length)&&!(loadFailed&&!notes.length)&&<div className="page-count" aria-live="polite">{orderBusy?'Đang lưu…':visible.length+' ghi chú'}</div>}{(query||view==='trash'||view==='reminders'||view==='archive')&&<p className="section-subtitle">{query?'Kết quả tìm kiếm':view==='trash'?'Bạn có thể khôi phục hoặc xóa vĩnh viễn.':view==='reminders'?'Những ghi chú có thời gian nhắc.':'Ghi chú được cất gọn, luôn có thể mở lại.'}</p>}</div>{!(loading&&!notes.length)&&!(loadFailed&&!notes.length)&&<div className="page-heading-actions">{activeLabel&&<IconButton icon="trash" className="note-label-delete" label={'Xóa nhãn '+activeLabel.name} disabled={labelBusy} onClick={()=>{setLabelError('');setDeleteLabelId(activeLabel.id)}}/>}<IconButton className="note-layout-toggle" icon={layout==='grid'?'list':'grid'} label={layout==='grid'?'Xem dạng danh sách':'Xem dạng lưới'} onClick={()=>{drag.cancel();setLayout(layout==='grid'?'list':'grid')}}/></div>}</section>
   {activeLabel&&deleteLabelId===activeLabel.id&&<div className="label-delete-inline active-label-delete" role="group" aria-label="Xác nhận xóa nhãn"><strong>Xóa nhãn “{activeLabel.name}”?</strong><small>Tất cả ghi chú vẫn được giữ.</small>{labelError&&<p role="alert" className="error-message">{labelError}</p>}<div><button type="button" className="quiet-btn" disabled={labelBusy} onClick={()=>setDeleteLabelId(null)}>Hủy</button><button type="button" className="label-delete-action" autoFocus disabled={labelBusy} onClick={async()=>{if(await labelAction(async()=>{await noteApi.deleteLabel(activeLabel.id)})){setDeleteLabelId(null);flash('Đã xóa nhãn')}}}>{labelBusy?'Đang xóa…':'Xóa nhãn'}</button></div></div>}
   {globalError&&<div role="alert" className="global-error"><Icon name="alert"/><span>{globalError}</span><IconButton icon="close" label="Đóng thông báo lỗi" onClick={()=>setGlobalError('')}/></div>}
   {errors.length>0&&<div className="global-error" role="alert"><Icon name="alert"/><div><strong>{errors.length} ghi chú chưa được lưu</strong><p>Bản nháp vẫn được giữ. Mở ghi chú để xử lý.</p><div className="error-notes">{errors.map(([id])=><button type="button" className="quiet-btn" key={id} onClick={()=>setEditorId(id)}>{titleOf(notes.find(n=>n.id===id)!)}</button>)}</div></div></div>}
   {loading&&!notes.length?<div className="notes-loading" role="status"><span>Đang tải ghi chú…</span><div className={'notes-grid '+layout} aria-hidden="true">{[0,1,2].map(i=><div className="note-skeleton" key={i}><div/><span/><span/></div>)}</div></div>:loadFailed&&!notes.length?<div className="empty-state load-recovery"><Icon name="alert" width="34" height="34"/><h2>Chưa tải được ghi chú</h2><button type="button" className="primary-btn" onClick={()=>void refresh()}><Icon name="refresh"/> Thử lại</button></div>:<>
    {(view==='notes'||typeof view==='object')&&!query&&<section className="composer" aria-label="Tạo ghi chú"><button type="button" className="composer-main" disabled={creating||loading} onClick={()=>void create()}><span className="composer-plus"><Icon name="plus"/></span><span>{creating?'Đang tạo ghi chú…':'Ghi lại một điều gì đó…'}</span></button><div className="composer-actions">{(['checklist','drawing'] as const).map(kind=><IconButton key={kind} icon={chosenKind[kind].icon} label={'Tạo '+chosenKind[kind].name.toLowerCase()} disabled={creating||loading} onClick={()=>void create(kind)}/>)}</div></section>}
    {pinned.length>0&&<section className="notes-group"><h2><Icon name="pin" width="17" height="17"/> Đã ghim</h2><div className={'notes-grid '+layout} data-order-group="pinned">{pinned.slice(0,pinnedLimit).map(renderCard)}</div>{pinned.length>pinnedLimit&&<div className="notes-more"><button type="button" className="quiet-btn" onClick={e=>moreCards('pinned',pinned,pinnedLimit,e.detail===0)}>Xem thêm {Math.min(CARD_PAGE,pinned.length-pinnedLimit)} ghi chú</button></div>}</section>}
    {rest.length>0&&<section className="notes-group">{pinned.length>0&&<h2>Ghi chú khác</h2>}<div className={'notes-grid '+layout} data-order-group="rest">{rest.slice(0,restLimit).map(renderCard)}</div>{rest.length>restLimit&&<div className="notes-more"><button type="button" className="quiet-btn" onClick={e=>moreCards('rest',rest,restLimit,e.detail===0)}>Xem thêm {Math.min(CARD_PAGE,rest.length-restLimit)} ghi chú</button></div>}</section>}
    {!visible.length&&<div className="empty-state"><EmptyArt/><h2>{query?'Chưa tìm thấy ghi chú':view==='notes'?'Trang giấy đầu tiên của bạn':view==='reminders'?'Chưa có lịch nhắc':view==='archive'?'Chưa có ghi chú lưu trữ':view==='trash'?'Thùng rác đang trống':'Chưa có ghi chú trong nhãn này'}</h2><p>{query?'Hãy thử tìm với từ khóa khác.':view==='notes'?'Bắt đầu từ một ý tưởng rất nhỏ.':view==='reminders'?'Đặt thời gian nhắc trong một ghi chú.':view==='trash'?'Các ghi chú bạn bỏ sẽ ở đây.':view==='archive'?'Những ghi chú lưu trữ sẽ xuất hiện ở đây.':'Tạo ghi chú hoặc gắn nhãn cho ghi chú đã có.'}</p>{(view==='notes'||typeof view==='object')&&!query&&<button type="button" className="quiet-btn" disabled={creating} onClick={()=>void create()}><Icon name="plus"/> Tạo ghi chú</button>}</div>}
   </>}
  </main>
  <button className="mobile-fab primary-btn" type="button" aria-label="Tạo ghi chú mới" disabled={creating||loading||(loadFailed&&!notes.length)} onClick={()=>void create()}><Icon name="plus" width="26" height="26"/></button>
  {!!notice&&<div role="status" className="toast"><Icon name="check"/>{notice}</div>}
  {editor&&<NoteEditor key={editor.id} note={editor} labels={labels} status={draftOpen?undefined:status[editor.id]} onEdit={draftOpen?editDraft:(patch,immediate)=>store.edit(editor.id,patch,immediate)} onClose={closeEditor} onRetry={choice=>void store.retry(editor.id,choice)} onAttach={draftOpen?async()=>{}:selected=>attachmentAction(editor.id,async()=>noteApi.attach(editor.id,await compressImage(selected)))} onDetach={draftOpen?()=>{}:id=>void attachmentAction(editor.id,()=>noteApi.detach(editor.id,id))} onDelete={draftOpen?()=>{}:()=>void permanentDelete(editor)} attachmentBusy={!draftOpen&&attachmentBusy===editor.id} onManageLabels={()=>setLabelDialog(true)} operationError={globalError} onClearError={()=>setGlobalError('')} draftMode={draftOpen?{saving:creating,canSave:hasDraftContent(draft),warning:draftWarning,onSave:()=>void saveDraft(),onDiscard:discardDraft,pendingItem:draft?.pendingItem??'',onPendingItemChange:editPendingItem}:undefined}/> }
  {labelDialog&&<LabelsDialog labels={labels} busy={labelBusy} error={labelError} onClose={()=>{setLabelDialog(false);setLabelError('')}} onCreate={name=>labelAction(async()=>{await noteApi.createLabel(name)})} onRename={(id,name)=>labelAction(async()=>{await noteApi.updateLabel(id,name)})} onDelete={id=>labelAction(async()=>{await noteApi.deleteLabel(id)})}/>}
  {settings&&<Dialog label="Cài đặt" onClose={()=>setSettings(false)} className="settings-dialog"><header className="dialog-header"><h2>Cài đặt</h2><IconButton icon="close" label="Đóng cài đặt" onClick={()=>setSettings(false)}/></header>
   {globalError&&<p className="error-message" role="alert">{globalError}</p>}
   <section className="settings-section"><h3>Giao diện</h3><div className="theme-choices">{(Object.entries(themeOptions) as [Theme,{label:string;icon:IconName}][]).map(([value,item])=><button type="button" key={value} aria-pressed={theme===value} onClick={()=>setTheme(value)}><Icon name={item.icon}/>{item.label}</button>)}</div></section>
   <section className="settings-section"><h3>Phong cách ứng dụng</h3><div className="app-style-choices">{(Object.entries(appStyles) as [AppStyle,string][]).map(([value,label])=><button type="button" className="app-style-choice" key={value} aria-pressed={appStyle===value} onClick={()=>setAppStyle(value)}><span className="app-style-preview" data-preview-style={value} aria-hidden="true"/><span>{label}</span></button>)}</div></section>
   <PaletteSettings preference={palette} onChange={setPalette} dark={resolvedDark}/>
   <section className="settings-section"><h3>Bố cục</h3><div className="theme-choices"><button type="button" aria-pressed={layout==='grid'} onClick={()=>setLayout('grid')}><Icon name="grid"/>Lưới</button><button type="button" aria-pressed={layout==='list'} onClick={()=>setLayout('list')}><Icon name="list"/>Danh sách</button></div></section>
   <section className="settings-section"><h3>Thông báo nhắc việc</h3><p className="muted tiny">{pushStatus?.message??'Đang kiểm tra khả năng nhận thông báo…'}</p><button type="button" className="quiet-btn" disabled={!pushStatus?.available||pushBusy} onClick={()=>void changePush()}><Icon name="clock"/>{pushBusy?'Đang xử lý…':pushStatus?.enabled?'Tắt thông báo trên thiết bị':'Bật thông báo trên thiết bị'}</button></section>
   <section className="settings-section"><h3>Dữ liệu</h3><p className="muted tiny">Xuất bản sao JSON gồm ghi chú, nhãn và ảnh. Khi nhập, ghi chú mới được thêm vào, không xóa nội dung cũ.</p><div className="settings-actions"><button className="quiet-btn" type="button" disabled={backupBusy} onClick={()=>void exportBackup()}><Icon name="download"/> Xuất sao lưu</button><button className="quiet-btn" type="button" disabled={backupBusy} onClick={()=>file.current?.click()}><Icon name="upload"/> Nhập sao lưu</button><input type="file" accept=".json,application/json" hidden ref={file} onChange={e=>{const selected=e.target.files?.[0];e.target.value='';if(selected)void importBackup(selected)}}/><button className="text-btn" disabled={loading||backupBusy} type="button" onClick={()=>void refresh()}><Icon name="refresh"/> {loading?'Đang tải lại…':'Tải lại dữ liệu'}</button></div>{backupBusy&&<p role="status" className="tiny muted">Đang xử lý bản sao lưu…</p>}</section>
   <section className="settings-section account-section"><div className="avatar">{user.username.slice(0,1).toUpperCase()}</div><span><strong>{user.username}</strong><small className="muted">Tài khoản Hepi Note</small></span><button type="button" className="quiet-btn" disabled={backupBusy} onClick={()=>void logOut()}><Icon name="logout"/> Đăng xuất</button></section>
  </Dialog>}
 </div>
}
createRoot(document.getElementById('root')!).render(<App/>);
