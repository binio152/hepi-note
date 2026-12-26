import {useState,type CSSProperties} from 'react';
import {Icon} from './icons';
import {MAX_CUSTOM_COLORS,normalizeHex,palettePresets,hexToRgb,rgbToHex,paletteTokens} from './palette';
import {paletteSeed,removeSwatch,selectCustom,selectPreset,upsertSwatch,type PalettePreference} from './palette-preference';
type Editing={id:string|null;label:string};
export function PaletteSettings({preference,onChange,dark}:{preference:PalettePreference;onChange:(next:PalettePreference)=>void;dark:boolean}){
 const [editing,setEditing]=useState<Editing|null>(null),[draft,setDraft]=useState('#597b59');
 const selectedSeed=paletteSeed(preference),validHex=normalizeHex(draft);
 const rgb=hexToRgb(validHex??'#597b59');
 const begin=(id:string|null,label:string,seed:string)=>{setEditing({id,label});setDraft(seed)};
 const pick=(next:PalettePreference)=>{setEditing(null);onChange(next)};
 const sample=(hex:string)=>({'--swatch':hex} as CSSProperties);
 const selectedLabel=preference.selected==='default'?'Mặc định theo phong cách':palettePresets.find(p=>'preset:'+p.id===preference.selected)?.label??`Màu tùy chỉnh ${preference.custom.findIndex(c=>'custom:'+c.id===preference.selected)+1}`;
 const preview=validHex?paletteTokens(validHex,dark):null;
 return <section className="settings-section palette-section" aria-label="Màu chủ đạo">
  <div className="palette-heading"><h3>Màu chủ đạo</h3><span>{selectedLabel}</span></div>
  <div className="workspace-palette" role="group" aria-label="Màu có sẵn">
   <button type="button" className="palette-default" aria-label="Mặc định theo phong cách" aria-pressed={preference.selected==='default'} onClick={()=>pick({...preference,selected:'default'})}><Icon name="spark" width="19" height="19"/><span>Mặc định</span></button>
   {palettePresets.map(p=><button key={p.id} type="button" className="workspace-swatch" style={sample(p.hex)} aria-label={p.label} title={p.label} aria-pressed={preference.selected==='preset:'+p.id} onClick={()=>pick(selectPreset(preference,p.id))}><span/>{preference.selected==='preset:'+p.id&&<Icon name="check" width="16" height="16"/>}</button>)}
  </div>
  <div className="workspace-palette-custom">
   <span className="muted tiny">Màu của bạn</span>
   <div className="workspace-palette" role="group" aria-label="Màu tùy chỉnh">
    {preference.custom.map((p,index)=>{const active=preference.selected==='custom:'+p.id;return <button key={p.id} type="button" className="workspace-swatch" style={sample(p.hex)} aria-label={`Màu tùy chỉnh ${index+1}: ${p.hex}`} title={active?'Chạm để sửa màu':p.hex} aria-pressed={active} onClick={()=>active?begin(p.id,`Màu tùy chỉnh ${index+1}`,p.hex):pick(selectCustom(preference,p.id))}><span/>{active&&<Icon name="check" width="16" height="16"/>}</button>})}
    {preference.custom.length<MAX_CUSTOM_COLORS&&<button type="button" className="workspace-swatch palette-add" aria-label="Thêm màu tùy chỉnh" title="Thêm màu tùy chỉnh" onClick={()=>begin(null,'Màu mới',selectedSeed??'#597b59')}><Icon name="plus" width="22" height="22"/></button>}
   </div>
  </div>
  {editing&&<div className="palette-editor"><div className="palette-editor-heading"><strong>{editing.label}</strong><button type="button" className="icon-btn" aria-label="Hủy chỉnh màu" onClick={()=>setEditing(null)}><Icon name="close" width="18" height="18"/></button></div>
   <div className="palette-value-row"><label className="native-color-input" title="Chọn màu RGB"><input type="color" aria-label="Chọn màu RGB" value={validHex??'#597b59'} onChange={e=>setDraft(e.target.value)}/></label><label className="hex-field"><span>Mã hex</span><input value={draft} maxLength={7} aria-label="Mã màu hex" onChange={e=>setDraft(e.target.value)} autoComplete="off" spellCheck={false}/></label></div>
   <div className="rgb-fields">{(['R','G','B'] as const).map((channel,index)=><label key={channel}><span>{channel}</span><input type="number" min={0} max={255} step={1} aria-label={'Giá trị '+channel} value={rgb[index]} onChange={e=>{const n=e.target.valueAsNumber;if(!Number.isFinite(n))return;const next=[...rgb];next[index]=Math.min(255,Math.max(0,Math.round(n)));setDraft(rgbToHex(next)??draft)}}/></label>)}</div>
   {preview&&<div className="palette-preview" style={{background:preview['--bg'],color:preview['--ink'],borderColor:preview['--line-strong']}}><span>Hepi Note</span><span style={{background:preview['--accent'],color:preview['--accent-ink']}}>Màu mới</span></div>}
   <div className="palette-editor-actions">
    {editing.id&&<button type="button" className="text-btn danger" onClick={()=>{pick(removeSwatch(preference,editing.id!))}}>Xóa màu</button>}
    <button type="button" className="primary-btn" disabled={!validHex} onClick={()=>{if(validHex)pick(upsertSwatch(preference,editing.id,validHex))}}>Lưu màu</button>
   </div>
  </div>}
 </section>
}
