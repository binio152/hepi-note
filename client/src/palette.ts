/**
 * Workspace-wide colour tokens from an sRGB seed. Style geometry, individual
 * paper colours/textures, pin ornaments and note data remain independent.
 *
 * Light and dark use the same chosen hue, adjusted only as necessary for
 * contrast. No direct CSS input, alpha, named colours, or CSS expressions.
 * Every returned token is an opaque, normalized six-digit hex colour.
 */
export type Rgb = [number, number, number];
export const DEFAULT_PALETTE_SEED = '#597b59';
export const MAX_CUSTOM_COLORS = 4;

export function normalizeHex(value: unknown): string | null {
  if (typeof value !== 'string' || !/^#?[0-9a-fA-F]{6}$/.test(value.trim())) return null;
  return '#' + value.trim().replace(/^#/, '').toLowerCase();
}
export function hexToRgb(value: string): Rgb {
  const hex = normalizeHex(value);
  if (!hex) throw new Error('Invalid hexadecimal RGB.');
  return [1, 3, 5].map(i => Number.parseInt(hex.slice(i,i+2), 16)) as Rgb;
}
export function rgbToHex(values: readonly number[]): string | null {
  if (values.length !== 3 || values.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return '#' + values.map(n=>n.toString(16).padStart(2,'0')).join('');
}
function mix(a: string, b: string, weight: number): string {
  const aa=hexToRgb(a), bb=hexToRgb(b);
  return rgbToHex(aa.map((n,i)=>Math.round(n*(1-weight)+bb[i]*weight)))!;
}
export function luminance(hex: string): number {
  const [r,g,b] = hexToRgb(hex).map(n=>{const x=n/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});
  return .2126*r + .7152*g + .0722*b;
}
export function contrast(a: string, b: string): number {
  const x=luminance(a), y=luminance(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}

/**
 * Keep the seed where possible; otherwise mix toward the appropriate neutral.
 * A binary search finds the least change and is deterministic on integer RGB.
 */
function ensure(color: string, backgrounds: readonly string[], toward: string, target: number): string {
  const good=(candidate:string)=>backgrounds.every(bg=>contrast(candidate,bg)>=target);
  if(good(color))return color;
  if(!good(toward))throw new Error('Palette contrast target is unreachable.');
  let lo=0,hi=1;
  // Once a channel mix with a white/black endpoint meets the threshold, its
  // luminance stays on the same acceptable side of all these backgrounds.
  for(let j=0;j<12;j++){
    const mid=(lo+hi)/2;
    if(good(mix(color,toward,mid)))hi=mid;else lo=mid;
  }
  const adjusted=mix(color,toward,hi);
  return good(adjusted)?adjusted:toward;
}

/** Presets have stable persisted ids. Style default is a separate UI choice. */
export const palettePresets = [
  {id:'sage',label:'Xanh lá',hex:'#597b59'},
  {id:'blue',label:'Xanh dương',hex:'#2858a4'},
  {id:'lavender',label:'Tím oải hương',hex:'#6651a3'},
  {id:'rose',label:'Hồng mận',hex:'#a14974'},
  {id:'amber',label:'Hổ phách',hex:'#93600d'},
  {id:'coral',label:'Cam san hô',hex:'#b34d41'},
  {id:'slate',label:'Xanh lam xám',hex:'#52657b'},
  {id:'teal',label:'Xanh ngọc',hex:'#146c73'},
] as const;
export type PalettePresetId = typeof palettePresets[number]['id'];

/** Names are intentionally explicit: removing them restores the style defaults. */
export const paletteTokenNames = [
  '--bg','--surface','--surface-soft','--ink','--muted','--line','--line-strong',
  '--accent','--accent-ink','--accent-soft','--accent-strong','--logo-ink','--logo-bg',
] as const;
type PaletteToken = typeof paletteTokenNames[number];

const WHITE='#ffffff', BLACK='#000000';
// The darkest light paper and lightest dark paper are included in contrast
// checks so inherited text, links, pin controls and chips remain readable
// without changing a note's chosen paper palette.
const PAPER_LIGHT='#d6ba90', PAPER_DARK='#544728';

export function paletteTokens(seed: string, dark: boolean): Record<PaletteToken,string> {
  const color=normalizeHex(seed) ?? DEFAULT_PALETTE_SEED;
  const toward=dark?WHITE:BLACK;
  const lightBg='#faf7f1', lightSurface='#fffdf9', lightSoft='#f3eee4';
  const darkBg='#23262b', darkSurface='#30343a', darkSoft='#393e45';
  const bg=mix(dark?darkBg:lightBg,color,dark?.08:.065);
  const surface=mix(dark?darkSurface:lightSurface,color,dark?.08:.025);
  const soft=mix(dark?darkSoft:lightSoft,color,dark?.095:.105);
  const accentSoft=mix(dark?darkSurface:lightSurface,color,dark?.13:.19);
  const workSurfaces=[bg,surface,soft,accentSoft];
  const allSurfaces=[...workSurfaces,dark?PAPER_DARK:PAPER_LIGHT];
  // Strong foregrounds have extra margin for small text and subdued texture.
  const ink=ensure(mix(color,dark?'#f1f2ee':'#202522',.88),allSurfaces,toward,7);
  const muted=ensure(mix(color,dark?'#c0c6bf':'#505652',.82),allSurfaces,toward,4.6);
  // Accent is dark enough (light UI), or light enough (dark UI), to function
  // both as small type/outline on paper and as filled primary control/logo.
  const accentFg=dark?'#15181b':'#ffffff';
  const accent=ensure(color,[...allSurfaces,accentFg],toward,4.6);
  // The accent foreground must itself contrast with the derived accent; the
  // chosen near-neutral always does, but this guard also covers quantization.
  const accentInk=contrast(accent,accentFg)>=4.6?accentFg:dark?BLACK:WHITE;
  const accentStrong=ensure(mix(accent,toward,.12),allSurfaces,toward,4.6);
  const lineStrong=ensure(mix(color,dark?'#95a1ad':'#69756f',.55),allSurfaces,toward,3.2);
  const line=mix(surface,lineStrong,.36);
  return {
    '--bg':bg,'--surface':surface,'--surface-soft':soft,
    '--ink':ink,'--muted':muted,'--line':line,'--line-strong':lineStrong,
    '--accent':accent,'--accent-ink':accentInk,'--accent-soft':accentSoft,'--accent-strong':accentStrong,
    '--logo-ink':accentInk,'--logo-bg':accent,
  };
}
