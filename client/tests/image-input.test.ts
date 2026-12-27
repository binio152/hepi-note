import test from 'node:test';
import assert from 'node:assert/strict';
import {detectImageMime,compressImage} from '../src/images.ts';
const ascii=(s:string)=>new Uint8Array([...s].map(c=>c.charCodeAt(0)));
test('sniff actual file bytes independently of MIME and name',()=>{
 assert.equal(detectImageMime(Uint8Array.of(255,216,255,1)),'image/jpeg');
 assert.equal(detectImageMime(Uint8Array.of(137,80,78,71,13,10,26,10)),'image/png');
 assert.equal(detectImageMime(ascii('RIFF1234WEBP')),'image/webp');
 assert.equal(detectImageMime(ascii('GIF89a')),'image/gif');
 assert.equal(detectImageMime(ascii('0000ftypavif0000avif')),'image/avif');
 assert.equal(detectImageMime(ascii('0000ftypheic0000mif1')),'image/heic');
 assert.equal(detectImageMime(ascii('0000ftypmp420000isom')),null);
 assert.equal(detectImageMime(ascii('not an image')),null);
});
test('reject empty and malformed photographs before decode',async()=>{
 await assert.rejects(compressImage(new File([],'empty.jpg',{type:'image/jpeg'})),/trống/);
 await assert.rejects(compressImage(new File([ascii('not an image')],'bad.jpg',{type:'image/jpeg'})),/Không nhận ra/);
});
