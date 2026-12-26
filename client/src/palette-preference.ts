import {MAX_CUSTOM_COLORS,normalizeHex,palettePresets} from './palette.ts';
export type CustomSwatch={id:string;hex:string};
export type PalettePreference={version:1;selected:string;custom:CustomSwatch[]};
export const defaultPalette=():PalettePreference=>({version:1,selected:'default',custom:[]});
const presetKey=(id:string)=>'preset:'+id;
const customKey=(id:string)=>'custom:'+id;
const slotIds=Array.from({length:MAX_CUSTOM_COLORS},(_,i)=>'slot-'+(i+1));
export function validatePalettePreference(raw:unknown):PalettePreference {
 const result=defaultPalette();
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return result;
 const value=raw as Record<string,unknown>;
 if(value.version!==1)return result;
 if(Array.isArray(value.custom)){
  const used=new Set<string>();
  for(const item of value.custom){
   if(!item||typeof item!=='object'||typeof item.id!=='string'||!slotIds.includes(item.id)||used.has(item.id))continue;
   const hex=normalizeHex(item.hex);if(!hex)continue;
   result.custom.push({id:item.id,hex});used.add(item.id);
   if(result.custom.length===MAX_CUSTOM_COLORS)break;
  }
 }
 const selected=typeof value.selected==='string'?value.selected:'default';
 if(selected==='default'||palettePresets.some(p=>presetKey(p.id)===selected)||result.custom.some(p=>customKey(p.id)===selected))result.selected=selected;
 return result;
}
export function paletteSeed(pref:PalettePreference):string|null{
 return palettePresets.find(p=>presetKey(p.id)===pref.selected)?.hex??pref.custom.find(p=>customKey(p.id)===pref.selected)?.hex??null;
}
export function upsertSwatch(pref:PalettePreference,id:string|null,rawHex:string):PalettePreference{
 const hex=normalizeHex(rawHex);if(!hex)return pref;
 if(id!==null){
  if(!pref.custom.some(s=>s.id===id))return pref;
  return{...pref,selected:customKey(id),custom:pref.custom.map(s=>s.id===id?{...s,hex}:s)};
 }
 if(pref.custom.length>=MAX_CUSTOM_COLORS)return pref;
 const next=slotIds.find(id=>!pref.custom.some(s=>s.id===id));if(!next)return pref;
 return{...pref,selected:customKey(next),custom:[...pref.custom,{id:next,hex}]};
}
export function removeSwatch(pref:PalettePreference,id:string):PalettePreference{
 return{...pref,selected:pref.selected===customKey(id)?'default':pref.selected,custom:pref.custom.filter(s=>s.id!==id)};
}
export const selectPreset=(pref:PalettePreference,id:string):PalettePreference=>palettePresets.some(p=>p.id===id)?{...pref,selected:presetKey(id)}:pref;
export const selectCustom=(pref:PalettePreference,id:string):PalettePreference=>pref.custom.some(p=>p.id===id)?{...pref,selected:customKey(id)}:pref;
