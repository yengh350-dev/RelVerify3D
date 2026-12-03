import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAssetBytes } from '../server/asset-validation.mjs';
import { validateUploadedAsset } from '../server/asset-admission.mjs';

export function makeGLB(doc, binary = null) {
  const json = Buffer.from(JSON.stringify(doc));
  const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32); json.copy(padded);
  const head = Buffer.alloc(20); head.write('glTF'); head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + padded.length + (binary ? 8 + binary.length : 0), 8);
  head.writeUInt32LE(padded.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  const parts = [head, padded];
  if (binary) { const h = Buffer.alloc(8); h.writeUInt32LE(binary.length); h.writeUInt32LE(0x004e4942, 4); parts.push(h, binary); }
  return Buffer.concat(parts);
}
const valid = { asset: { version: '2.0' }, buffers: [{ byteLength: 12 }], bufferViews: [{ buffer: 0, byteLength: 12 }] };
const fails = (ext, b, match) => assert.throws(() => validateAssetBytes(ext, b), e => e.status === 422 && e.code === 'INVALID_FILE' && match.test(e.message));
test('GLB admits a complete BIN-backed asset and embedded data URI', () => {
  validateAssetBytes('.glb', makeGLB(valid, Buffer.alloc(12)));
  validateAssetBytes('.glb', makeGLB({asset:{version:'2.0'},buffers:[{byteLength:3,uri:'data:application/octet-stream;base64,AAAA'}]}));
});
test('GLB rejects the previously accepted header-only file and wrong version', () => {
  const b = Buffer.alloc(16); b.write('glTF'); b.writeUInt32LE(16,8);
  fails('.glb', b, /版本|完整/);
  const v = makeGLB(valid, Buffer.alloc(12)); v.writeUInt32LE(1,4); fails('.glb',v,/版本/);
});
test('GLB rejects malformed chunks and truncated BIN even when total length is rewritten', () => {
  const b = makeGLB(valid, Buffer.alloc(12)).subarray(0,-4); b.writeUInt32LE(b.length,8);
  fails('.glb',b,/截断/);
  const a = makeGLB(valid, Buffer.alloc(12)); a.writeUInt32LE(3,12); fails('.glb',a,/数据块/);
});
test('GLB rejects external buffers/textures and out-of-bounds views', () => {
  fails('.glb',makeGLB({...valid,buffers:[{byteLength:12,uri:'https://example.invalid/a.bin'}]}),/外部资源/);
  fails('.glb',makeGLB({...valid,images:[{uri:'texture.png'}]},Buffer.alloc(12)),/外部资源/);
  fails('.glb',makeGLB({...valid,bufferViews:[{buffer:0,byteLength:16}]},Buffer.alloc(12)),/范围/);
  fails('.glb',makeGLB({...valid,images:[{bufferView:8}]},Buffer.alloc(12)),/不存在/);
});
const header = (format='ascii',n=1) => `ply\nformat ${format} 1.0\nelement vertex ${n}\nproperty float x\nproperty float y\nproperty float z\nend_header\n`;
test('PLY admits complete ASCII and both binary byte orders', () => {
  validateAssetBytes('.ply', Buffer.from(header()+'0 1 2\n'));
  for (const endian of ['little','big']) {
    const b=Buffer.alloc(12); b['writeFloat'+(endian==='little'?'LE':'BE')](1,0);
    validateAssetBytes('.ply',Buffer.concat([Buffer.from(header(`binary_${endian}_endian`)),b]));
  }
});
test('PLY rejects fake headers, truncated elements, nonfinite coordinates and extra data', () => {
  fails('.ply',Buffer.from('ply not a point cloud'),/头部/);
  fails('.ply',Buffer.from(header('ascii',2)+'0 1 2'),/截断/);
  fails('.ply',Buffer.from(header()+'0 NaN 2'),/数值/);
  fails('.ply',Buffer.from(header()+'0 1 2 3'),/额外/);
  fails('.ply',Buffer.concat([Buffer.from(header('binary_little_endian')),Buffer.alloc(8)]),/截断/);
});
test('PLY accepts valid mesh indices and rejects nonexistent vertex references', () => {
  const mesh = header().replace('end_header','element face 1\nproperty list uchar int vertex_indices\nend_header');
  validateAssetBytes('.ply',Buffer.from(mesh+'0 0 0\n3 0 0 0\n'));
  fails('.ply',Buffer.from(mesh+'0 0 0\n3 0 0 1\n'),/面索引/);
});
test('SPLAT rejects nonfinite positions and negative scales; JSON is parsed', () => {
  const b = Buffer.alloc(32); validateAssetBytes('.splat', b);
  b.writeFloatLE(Infinity,0); fails('.splat', b,/坐标/);
  b.writeFloatLE(0,0); b.writeFloatLE(-1,12); fails('.splat',b,/尺度/);
  fails('.splat',Buffer.alloc(31),/32 字节/);
  validateAssetBytes('.json',Buffer.from('{"items":[]}'));
  fails('.json',Buffer.from('{'),/JSON/);
});
test('upload validation worker preserves errors, cancellation and bounded admission', async () => {
  const controller = new AbortController();controller.abort();
  await assert.rejects(validateUploadedAsset('.json',Buffer.from('{}'),{signal:controller.signal}),e=>e.code==='UPLOAD_ABORTED');
  const first=validateUploadedAsset('.glb',makeGLB(valid,Buffer.alloc(12)));
  const second=validateUploadedAsset('.json',Buffer.from('{}'));
  await assert.rejects(validateUploadedAsset('.json',Buffer.from('{}')),e=>e.status===429 && e.code==='ASSET_CHECK_BUSY');
  await Promise.all([first,second]);
  await assert.rejects(validateUploadedAsset('.ply',Buffer.from('ply')),e=>e.status===422 && e.code==='INVALID_FILE');
  const abort=new AbortController();
  const request=validateUploadedAsset('.json',Buffer.from('{}'),{signal:abort.signal});abort.abort();
  await assert.rejects(request,e=>e.code==='UPLOAD_ABORTED');
  await validateUploadedAsset('.json',Buffer.from('{}'));
});
