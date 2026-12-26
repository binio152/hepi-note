import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PALETTE_SEED, MAX_CUSTOM_COLORS, normalizeHex, hexToRgb, rgbToHex, contrast,
  palettePresets, paletteTokens, paletteTokenNames,
} from '../src/palette.ts';

test('Hex/RGB validation and persistent preset contract',()=>{
 assert.equal(normalizeHex(' #AbC001 '),'#abc001');
 assert.equal(normalizeHex('ABC001'),'#abc001');
 for(const value of ['#abc','#12345678','fffff','red','rgb(1,2,3)','var(--a)','#g00000','',null,1,{},[]])assert.equal(normalizeHex(value),null);
 assert.deepEqual(hexToRgb('#abcdef'),[171,205,239]);
 assert.throws(()=>hexToRgb('unsafe'));
 assert.equal(rgbToHex([0,16,255]),'#0010ff');
 for(const values of [[-1,1,2],[0,0,256],[0,0,1.2],[0,1],[0,1,2,3],[NaN,0,0]])assert.equal(rgbToHex(values),null);
 assert.equal(MAX_CUSTOM_COLORS,4);
 assert(palettePresets.length>=6);
 assert.equal(new Set(palettePresets.map(x=>x.id)).size,palettePresets.length);
 assert.equal(new Set(palettePresets.map(x=>x.hex)).size,palettePresets.length);
 for(const entry of palettePresets)assert.equal(normalizeHex(entry.hex),entry.hex);
 assert.deepEqual(paletteTokens('bad',false),paletteTokens(DEFAULT_PALETTE_SEED,false));
 assert.deepEqual(Object.keys(paletteTokens('#000000',false)),[...paletteTokenNames]);
});

function audit(seed:string,dark:boolean){
 const tokens=paletteTokens(seed,dark);
 for(const value of Object.values(tokens))assert.match(value,/^#[0-9a-f]{6}$/);
 const surfaces=['--bg','--surface','--surface-soft','--accent-soft'].map(name=>tokens[name as keyof typeof tokens]);
 // Include conservative extremes of independent note papers.
 surfaces.push(dark?'#544728':'#d6ba90');
 for(const surface of surfaces){
  assert(contrast(tokens['--ink'],surface)>=7,seed+' ink '+surface);
  assert(contrast(tokens['--muted'],surface)>=4.5,seed+' muted '+surface);
  assert(contrast(tokens['--accent'],surface)>=4.5,seed+' accent '+surface);
  assert(contrast(tokens['--accent-strong'],surface)>=4.5,seed+' strong accent '+surface);
  assert(contrast(tokens['--line-strong'],surface)>=3,seed+' focus/boundary '+surface);
 }
 assert(contrast(tokens['--accent'],tokens['--accent-ink'])>=4.5,seed+' button');
 assert(contrast(tokens['--logo-bg'],tokens['--logo-ink'])>=4.5,seed+' logo');
 assert.equal(tokens['--logo-bg'],tokens['--accent']);
 assert.equal(tokens['--logo-ink'],tokens['--accent-ink']);
 assert.notEqual(tokens['--bg'],tokens['--surface']);
 assert.deepEqual(tokens,paletteTokens(seed,dark));
}
test('Curated presets, pure hues, very dark and very pale arbitrary RGB work in both modes',()=>{
 const seeds=[...palettePresets.map(x=>x.hex),'#000000','#020408','#ffffff','#fefdfc','#ff0000','#00ff00','#0000ff','#ffff00','#00ffff','#ff00ff','#777777'];
 for(const seed of seeds)for(const dark of [false,true])audit(seed,dark);
 assert.notDeepEqual(paletteTokens('#ff0000',false),paletteTokens('#0000ff',false));
 assert.notDeepEqual(paletteTokens('#ff0000',false),paletteTokens('#ff0000',true));
});
test('Systematic sRGB grid: 729 seeds x 2 appearances',()=>{
 const levels=[0,32,64,96,128,160,192,224,255];
 for(const r of levels)for(const g of levels)for(const b of levels){
  const seed=rgbToHex([r,g,b])!;
  for(const dark of [false,true])audit(seed,dark);
 }
});
