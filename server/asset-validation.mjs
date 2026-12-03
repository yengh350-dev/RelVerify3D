// Structural admission checks, not a full glTF semantic validator or physical calibration.
const reject = (message) => {
  throw Object.assign(new Error(message), { status: 422, code: "INVALID_FILE" });
};
const uint = (n) => Number.isSafeInteger(n) && n >= 0;
function json(bytes) {
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { reject("JSON 内容无法解析，请检查编码及文件是否完整"); }
}
function embedded(uri) {
  if (typeof uri !== "string" || !uri.startsWith("data:"))
    reject("GLB 包含外部资源，请将纹理和缓冲区嵌入文件后重新导出");
  const match = /^data:[^,]*;base64,([A-Za-z0-9+/]*={0,2})$/.exec(uri);
  if (!match || match[1].length % 4) reject("GLB 的内嵌 data URI 格式不正确");
  return Buffer.from(match[1], "base64").length;
}
function glb(b) {
  if (b.length < 20 || b.toString("ascii", 0, 4) !== "glTF" || b.readUInt32LE(4) !== 2)
    reject("需要完整的 GLB 2.0 文件，文件头或版本不正确");
  if (b.readUInt32LE(8) !== b.length) reject("GLB 声明长度与实际文件长度不同");
  let offset = 12, document, binaryLength = null, chunk = 0;
  while (offset < b.length) {
    if (offset + 8 > b.length) reject("GLB 块头被截断");
    const length = b.readUInt32LE(offset), type = b.readUInt32LE(offset + 4);
    offset += 8;
    if (length % 4 || offset + length > b.length) reject("GLB 数据块长度不正确或文件被截断");
    if (chunk === 0 && type !== 0x4e4f534a) reject("GLB 首块必须是 JSON");
    if (type === 0x4e4f534a) {
      if (chunk !== 0) reject("GLB 包含重复或顺序错误的 JSON 块");
      document = json(b.subarray(offset, offset + length));
    }
    if (type === 0x004e4942) {
      if (binaryLength !== null || chunk !== 1) reject("GLB BIN 块重复或顺序错误");
      binaryLength = length;
    }
    offset += length;
    chunk++;
  }
  if (!document || document.asset?.version !== "2.0") reject("GLB 缺少 glTF 2.0 asset 信息");
  for (const key of ["buffers", "bufferViews", "images"])
    if (document[key] !== undefined && !Array.isArray(document[key])) reject(`GLB ${key} 必须为数组`);
  const buffers = document.buffers || [], views = document.bufferViews || [];
  buffers.forEach((buffer, index) => {
    if (!buffer || !uint(buffer.byteLength) || !buffer.byteLength) reject("GLB 缓冲区长度不正确");
    if (buffer.uri !== undefined) {
      if (embedded(buffer.uri) < buffer.byteLength) reject("GLB 内嵌缓冲区被截断");
    } else if (index !== 0 || binaryLength === null || binaryLength < buffer.byteLength || binaryLength - buffer.byteLength > 3) {
      reject("GLB BIN 块与缓冲区声明不匹配");
    }
  });
  views.forEach((view) => {
    if (!view || !uint(view.buffer) || !buffers[view.buffer] || !uint(view.byteOffset ?? 0) || !uint(view.byteLength) || !view.byteLength || (view.byteOffset ?? 0) + view.byteLength > buffers[view.buffer].byteLength)
      reject("GLB bufferView 超出缓冲区范围");
  });
  for (const image of document.images || []) {
    if (!image || (image.uri === undefined) === (image.bufferView === undefined)) reject("GLB 纹理资源声明不正确");
    if (image.uri !== undefined) embedded(image.uri);
    else if (!uint(image.bufferView) || !views[image.bufferView]) reject("GLB 纹理引用的 bufferView 不存在");
  }
}
const types = {
  char: [1, "Int8"], int8: [1, "Int8"], uchar: [1, "UInt8"], uint8: [1, "UInt8"],
  short: [2, "Int16"], int16: [2, "Int16"], ushort: [2, "UInt16"], uint16: [2, "UInt16"],
  int: [4, "Int32"], int32: [4, "Int32"], uint: [4, "UInt32"], uint32: [4, "UInt32"],
  float: [4, "Float"], float32: [4, "Float"], double: [8, "Double"], float64: [8, "Double"],
};
function ply(b) {
  const header = b.subarray(0, Math.min(b.length, 65536)).toString("ascii");
  const end = /(?:\r\n|\n|\r)end_header(?:\r\n|\n|\r)/.exec(header);
  if (!/^ply(?:\r\n|\n|\r)/.test(header) || !end) reject("PLY 需要完整头部及 end_header，头部不能超过 64 KB");
  const offset = end.index + end[0].length;
  let format, current;
  const elements = [];
  for (const line of header.slice(0, end.index).split(/\r\n|\n|\r/)) {
    const parts = line.trim().split(/\s+/);
    if (parts[0] === "format") {
      if (format || parts[2] !== "1.0" || !["ascii", "binary_little_endian", "binary_big_endian"].includes(parts[1])) reject("PLY 格式或版本不受支持");
      format = parts[1];
    } else if (parts[0] === "element") {
      const count = Number(parts[2]);
      if (parts.length !== 3 || !uint(count) || elements.some(e => e.name === parts[1])) reject("PLY 元素数量或名称不正确");
      current = { name: parts[1], count, properties: [] }; elements.push(current);
    } else if (parts[0] === "property") {
      if (!current) reject("PLY 属性缺少所属元素");
      const list = parts[1] === "list", type = list ? parts[3] : parts[1], name = list ? parts[4] : parts[2];
      if (!types[type] || !name || (list && (!types[parts[2]] || /Float|Double/.test(types[parts[2]][1]))) || current.properties.some(p => p.name === name)) reject("PLY 属性类型或名称不正确");
      current.properties.push({ type, name, countType: list ? parts[2] : null });
    }
  }
  const vertex = elements.find(e => e.name === "vertex");
  if (!format || !vertex?.count || !["x", "y", "z"].every(n => vertex.properties.some(p => p.name === n && !p.countType))) reject("PLY 必须包含非空 vertex 与 x/y/z 坐标");
  let cursor = offset;
  const body = format === "ascii" ? b.subarray(offset).toString("utf8") : null;
  const token = /\S+/gy;
  let char = 0;
  function number(type) {
    let value;
    if (body !== null) {
      while (char < body.length && /\s/.test(body[char])) char++;
      token.lastIndex = char;
      const found = token.exec(body);
      if (!found) reject("PLY 元素数据被截断");
      char = token.lastIndex;
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(found[0])) reject("PLY 含无效数值");
      value = Number(found[0]);
    } else {
      const [size, method] = types[type];
      if (cursor + size > b.length) reject("PLY 二进制数据被截断");
      value = b['read' + method + (size === 1 ? '' : format === 'binary_little_endian' ? 'LE' : 'BE')](cursor);
      cursor += size;
    }
    if (!Number.isFinite(value)) reject("PLY 含非有限数值");
    return value;
  }
  // Every element consumes at least one scalar. This bound prevents enormous declared loops.
  for (const element of elements) {
    if (!element.properties.length || element.count > b.length - offset) reject("PLY 元素声明与数据量不匹配");
    for (let row = 0; row < element.count; row++) for (const property of element.properties) {
      const count = property.countType ? number(property.countType) : 1;
      if (!uint(count) || count > b.length - offset) reject("PLY 列表长度不正确");
      for (let k = 0; k < count; k++) {
        const value = number(property.type);
        if (element.name === "face" && ["vertex_indices", "vertex_index"].includes(property.name) && (!uint(value) || value >= vertex.count)) reject("PLY 面索引超出顶点范围");
      }
    }
  }
  if (body !== null ? body.slice(char).trim().length : cursor !== b.length) reject("PLY 含未声明的额外数据");
}
export function validateAssetBytes(extension, bytes) {
  if (extension === ".glb") return glb(bytes);
  if (extension === ".ply") return ply(bytes);
  if (extension === ".json") { json(bytes); return; }
  if (extension === ".splat") {
    if (!bytes.length || bytes.length % 32) reject("SPLAT 文件必须包含完整的 32 字节记录");
    for (let row = 0; row < bytes.length; row += 32)
      for (let field = 0; field < 6; field++) {
        const n = bytes.readFloatLE(row + field * 4);
        if (!Number.isFinite(n) || (field >= 3 && n < 0)) reject("SPLAT 坐标或尺度无效");
      }
    return;
  }
  reject("支持自包含 GLB 2.0、PLY、32 字节 SPLAT 和 JSON 文件");
}
