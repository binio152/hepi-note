import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultPalette,validatePalettePreference,paletteSeed,upsertSwatch,selectCustom,selectPreset,removeSwatch} from '../src/palette-preference.ts';
test('invalid preferences and removed style selections safely fall back',()=>{
 for(const raw of [null,[],{},'bad',{version:3,selected:'preset:blue'},{version:1,selected:'preset:unknown',custom:[]}])assert.deepEqual(validatePalettePreference(raw),defaultPalette());
});
test('custom RGB colors have at most four stable distinct slots',()=>{
 let p=defaultPalette();for(const hex of ['#123456','#abcdef','#ff0000','#000000'])p=upsertSwatch(p,null,hex);
 assert.equal(p.custom.length,4);assert.equal(paletteSeed(p),'#000000');assert.equal(upsertSwatch(p,null,'#fffaaa'),p);
 const id=p.custom[0].id;p=selectCustom(p,id);p=upsertSwatch(p,id,'#FEFEFE');assert.equal(p.custom.length,4);assert.equal(paletteSeed(p),'#fefefe');assert.equal(p.custom[0].id,id);
 p=removeSwatch(p,id);assert.equal(p.custom.length,3);assert.equal(p.selected,'default');assert.equal(paletteSeed(p),null);
 p=upsertSwatch(p,null,'#aabbcc');assert.equal(p.custom.length,4);assert.equal(p.custom.at(-1)?.id,id);
});
test('sanitize untrusted stored RGB strings and duplicate/unknown slots',()=>{
 const p=validatePalettePreference({version:1,selected:'custom:slot-1',custom:[{id:'slot-1',hex:'ABCDEF'},{id:'slot-1',hex:'#123456'},{id:'slot-2',hex:'url(foo)'},{id:'slot-3',hex:'#000000'},{id:'slot-4',hex:'#ffffff'},{id:'evil',hex:'#ff0000'}]});
 assert.deepEqual(p.custom,[{id:'slot-1',hex:'#abcdef'},{id:'slot-3',hex:'#000000'},{id:'slot-4',hex:'#ffffff'}]);
 assert.equal(paletteSeed(p),'#abcdef');assert.equal(paletteSeed(selectPreset(p,'blue')),'#2858a4');
 assert.equal(upsertSwatch(p,null,'#fff'),p);assert.equal(upsertSwatch(p,'missing','#123456'),p);
 const roundtrip=validatePalettePreference(JSON.parse(JSON.stringify(p)));assert.deepEqual(roundtrip,p);
});
