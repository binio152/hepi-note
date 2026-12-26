import type {SVGProps} from 'react';
export type IconName='note'|'menu'|'search'|'plus'|'checklist'|'draw'|'pin'|'archive'|'trash'|'restore'|'clock'|'tag'|'grid'|'list'|'sun'|'moon'|'system'|'close'|'more'|'image'|'palette'|'chevronDown'|'chevronUp'|'check'|'logout'|'edit'|'arrowLeft'|'arrowRight'|'upload'|'download'|'undo'|'refresh'|'settings'|'eye'|'eyeOff'|'file'|'alert'|'spark'|'book'|'redo'|'marker'|'eraser';
const paths:Record<IconName,React.ReactNode>={
 note:<><path d="M5 3.8h13a2 2 0 0 1 2 2v12.6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5.5"/><path d="M7 8h10M7 12h9M7 16h6"/></>,
 menu:<><path d="M4 6h16M4 12h16M4 18h16"/></>,
 search:<><circle cx="10.5" cy="10.5" r="6.6"/><path d="m15.6 15.6 4.6 4.6"/></>,
 plus:<path d="M12 4.5v15M4.5 12h15"/>,
 checklist:<><path d="m4 6 1.8 2 3.1-4M4 12l1.8 2 3.1-4M4 18l1.8 2 3.1-4M12 7h8M12 13h8M12 19h8"/></>,
 draw:<><path d="m4 17 1 3 3-1 11-11-4-4L4 15Zm9-11 4 4M4 17l3 2M4 22c3-1 7-1 10-1 2 0 4-1 6-2"/></>,
 pin:<><path d="m8 3 9 1-1.5 6 3 3-1 1.5L7 13.5 6 12l3-2zM11.8 14v7"/></>,
 archive:<><rect x="4" y="3.8" width="16" height="4.2" rx="1"/><path d="M5 8v10c0 1 .7 2 2 2h10c1.3 0 2-1 2-2V8m-10 4h6"/></>,
 trash:<><path d="M4 6h16M8 6V3h8v3M6 6l1 14h10l1-14M10 9v7m4-7v7"/></>,
 restore:<><path d="M4 12a8 8 0 1 1 3 6M4 5v7h7M12 7v5l3 2"/></>,
 clock:<><circle cx="12" cy="12" r="8.7"/><path d="M12 7v5l3.5 2.5"/></>,
 tag:<><path d="M4 4h7l9 9-7 7-9-9z"/><circle cx="8.5" cy="8.5" r="1"/></>,
 grid:<><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></>,
 list:<><path d="M4 6h16M4 12h16M4 18h16"/></>,
 sun:<><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></>,
 moon:<path d="M20 15.1A8.7 8.7 0 0 1 8.9 4a8.9 8.9 0 1 0 11.1 11.1Z"/>,
 system:<><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v3m-5 0h10"/></>,
 close:<path d="m6 6 12 12M18 6 6 18"/>,
 more:<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
 image:<><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.8"/><path d="m4 17 5-5 3 3 3-4 5 6"/></>,
 palette:<><path d="M12 3a9 9 0 1 0 0 18c2 0 2.4-2 1.2-3l-.5-.4c-.7-.7-.2-1.7.8-1.7h3A4.5 4.5 0 0 0 21 11c0-4.4-4-8-9-8Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="11" cy="7" r="1"/><circle cx="16" cy="8" r="1"/></>,
 chevronDown:<path d="m6 9 6 6 6-6"/>,chevronUp:<path d="m6 15 6-6 6 6"/>,
 check:<path d="m5 12 4 4L19 6"/>,
 logout:<><path d="M10 4H5v16h5m4-13 5 5-5 5M9 12h10"/></>,
 edit:<><path d="m4 16 1 4 4-1 12-12-4-4L5 15Zm10-11 4 4"/></>,
 arrowLeft:<path d="m12 5-7 7 7 7M5 12h14"/>,arrowRight:<path d="m12 5 7 7-7 7M5 12h14"/>,
 upload:<><path d="M12 15V4m-5 5 5-5 5 5M4 15v5h16v-5"/></>,
 download:<><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></>,
 undo:<><path d="M9 5 4 10l5 5M4 10h12a5 5 0 0 1 0 10h-3"/></>,
 refresh:<><path d="M20 10a8 8 0 1 0-2 8m2-14v6h-6"/></>,
 settings:<><path d="m10 3-1 3-3 1-3 4 2 2v3l3 1 2 4 4-1 1-3 3-1 3-4-2-2V7l-3-1-2-3z"/><circle cx="12" cy="12" r="3"/></>,
 eye:<><path d="M2 12s3-6 10-6 10 6 10 6-3 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.6"/></>,
 eyeOff:<><path d="m3 3 18 18M10 6h2c7 0 10 6 10 6a15 15 0 0 1-3 3M6 7c-2.5 2-4 5-4 5s3 6 10 6c1.2 0 2.4-.2 3.4-.6"/></>,
 file:<><path d="M5 3h10l4 4v14H5zM15 3v4h4M8 12h8m-8 4h6"/></>,
 alert:<><path d="m12 3 10 18H2zM12 9v5m0 3v.1"/></>,
 spark:<><path d="M12 3c0 5-4 9-9 9 5 0 9 4 9 9 0-5 4-9 9-9-5 0-9-4-9-9Z"/></>,
 redo:<path d="m15 5 5 5-5 5m5-5H8a5 5 0 0 0 0 10h3"/>,
 marker:<><path d="m4 16 12-12 5 5L9 21H4zm0 1 3 3m6-13 5 5"/><path d="M3 22h17" strokeWidth="3"/></>,
 eraser:<><path d="m4 15 10-11 7 7-10 10H9zM9 21h10m-9-13 7 7"/></>,
 book:<><path d="M12 6c-3-3-6-3-10-2v15c4-1 7-1 10 2 3-3 6-3 10-2V4c-4-1-7-1-10 2Zm0 0v15"/></>
};
export function Icon({name,...props}:{name:IconName}&SVGProps<SVGSVGElement>){return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>}
export function Brand({compact=false}:{compact?:boolean}){return <div className="brand"><svg className="hepi-brand-mark" viewBox="0 0 256 256" width="39" height="39" aria-hidden="true" focusable="false">
 <rect x="2" y="2" width="252" height="252" rx="48" fill="var(--surface-soft)"/>
 <rect x="39" y="23" width="144" height="211" rx="17" fill="var(--surface)" stroke="var(--line-strong)" strokeWidth="5"/>
 <rect data-logo-cover="" x="24" y="18" width="145" height="211" rx="17" fill="var(--logo-bg,var(--accent))"/>
 <path d="M46 22v203" stroke="var(--logo-ink,var(--accent-ink))" opacity=".36" strokeWidth="4"/>
 <path d="M17 57h29M17 103h29M17 149h29M17 195h29" stroke="var(--accent-strong)" strokeWidth="9" strokeLinecap="round"/>
 <path data-logo-h="" fill="var(--logo-ink,var(--accent-ink))" transform="translate(29 43) scale(.64)" d="M57 54 108 39V95L57 110Z M57 135 108 121V177L57 192Z M132 115 183 102V203L132 217Z"/>
 <g transform="rotate(9 210 130)">
  <rect x="190" y="42" width="30" height="144" rx="7" fill="var(--logo-bg,var(--accent))"/>
  <path d="M190 67h30M205 73v107" stroke="var(--logo-ink,var(--accent-ink))" strokeWidth="5" opacity=".72"/>
  <path d="M190 183h30l-15 35Z" fill="var(--surface)" stroke="var(--accent-strong)" strokeWidth="4" strokeLinejoin="round"/>
  <path d="m199 204 12 0-6 14Z" fill="var(--accent-strong)"/>
 </g>
 </svg>{!compact&&<span><strong>Hepi<span>Note</span></strong><small>Sổ tay mỗi ngày</small></span>}</div>}
export function EmptyArt(){return <svg className="empty-art" viewBox="0 0 250 182" fill="none" aria-hidden="true">
 <path d="M36 151c39-8 93-5 171 0" stroke="currentColor" strokeOpacity=".14" strokeWidth="3" strokeLinecap="round"/>
 <path d="M57 43c41-6 86-8 142-2l-3 105-138-1Z" fill="#e8dbc2" stroke="#8c9276" strokeWidth="1.8" strokeLinejoin="round" transform="rotate(-7 120 90)"/>
 <path d="M62 39q65-5 134 2l-5 108q-61-6-128-1Z" fill="#fffdf4" stroke="#4e6453" strokeWidth="2.3" strokeLinejoin="round"/>
 <path d="M78 39v108M55 57h15m-15 24h15m-14 24h15m-15 24h15" stroke="#6d8062" strokeWidth="2.5" strokeLinecap="round"/>
 <path d="M92 61l77 1m-77 23 77 1m-77 23 55 1m-55 23 29 1" stroke="#ced5c4" strokeWidth="2" strokeLinecap="round"/>
 <path d="m125 86 13 13 32-31" stroke="#7a9872" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
 <path d="m205 64 13-12 8 8-14 12-13 43-8 7 1-11z" fill="#efd17b" stroke="#596954" strokeWidth="2"/>
 <path d="M198 18v11m-6-5h12M36 43v8m-4-4h8m188 85 7-8" stroke="#c9a352" strokeWidth="2.5" strokeLinecap="round"/>
 </svg>}
