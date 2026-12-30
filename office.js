/* Local OOXML text import. No external relationships, macros or embedded files are opened. */
(() => {
  'use strict';
  const MB = 1024 * 1024;
  const invalid = 'ไฟล์ Office ไม่สมบูรณ์ ถูกเข้ารหัส หรือใช้รูปแบบที่ไม่รองรับ กรุณาบันทึกเป็น DOCX หรือ PPTX ใหม่';
  const large = 'ไฟล์ Office มีขนาดใหญ่เกินไป กรุณาแบ่งไฟล์ให้เล็กลง (ไม่เกิน 20 MB, 1,000 ย่อหน้าใน Word, 120 สไลด์ และ 320,000 ตัวอักษรต่อไฟล์)';
  class ReadError extends Error {}
  const check = (valid, message = invalid) => { if (!valid) throw new ReadError(message); };
  const utf = new TextDecoder('utf-8', { fatal: true });
  const crcTable = Uint32Array.from({length: 256}, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n;
  });
  function archive(buffer) {
    const bytes = new Uint8Array(buffer), v = new DataView(buffer);
    const u16 = i => v.getUint16(i, true), u32 = i => v.getUint32(i, true);
    const names = new Map();
    let end = bytes.length - 22;
    const limit = Math.max(0, end - 65535);
    while (end >= limit && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
    check(end >= limit && u32(end + 4) === 0 && u16(end + 8) === u16(end + 10));
    const count = u16(end + 10), base = u32(end + 16);
    check(count <= 4096, large);
    check(base + u32(end + 12) === end);
    let pos = base;
    for (let n = 0; n < count; n++) {
      check(pos + 46 <= end && u32(pos) === 0x02014b50 && !u16(pos + 34));
      const len = u16(pos + 28), start = pos + 46;
      const next = start + len + u16(pos + 30) + u16(pos + 32);
      check(len > 0 && len <= 1024 && next <= end);
      const name = utf.decode(bytes.subarray(start, start + len));
      check(!names.has(name) && !/(^|\/)\.\.(\/|$)|^\/|\\|\0/.test(name));
      names.set(name, pos);
      pos = next;
    }
    check(pos === end);
    let expanded = 0;
    async function xml(name) {
      const entry = names.get(name);
      check(entry !== undefined);
      const offset = u32(entry + 42), compressed = u32(entry + 20), size = u32(entry + 24);
      const method = u16(entry + 10), flags = u16(entry + 8);
      check(size <= 8 * MB && (expanded += size) <= 24 * MB, large);
      check((method === 0 || method === 8) && !(flags & 0x41));
      check(offset + 30 <= base && u32(offset) === 0x04034b50 && u16(offset + 6) === flags && u16(offset + 8) === method);
      const header = offset + 30, tail = header + u16(offset + 26), start = tail + u16(offset + 28);
      check(start + compressed <= base && utf.decode(bytes.subarray(header, tail)) === name);
      const input = bytes.subarray(start, start + compressed);
      let data = input;
      if (method === 8) {
        let stream;
        try { stream = new DecompressionStream('deflate-raw'); }
        catch { throw new ReadError('เบราว์เซอร์นี้เปิดไฟล์ Office ที่บีบอัดไม่ได้ กรุณาใช้เบราว์เซอร์รุ่นใหม่หรือวางข้อความแทน'); }
        const reader = new Blob([input]).stream().pipeThrough(stream).getReader();
        data = new Uint8Array(size);
        let used = 0;
        try {
          for (;;) {
            const part = await reader.read();
            if (part.done) break;
            check(used + part.value.length <= size, large);
            data.set(part.value, used);
            used += part.value.length;
          }
          check(used === size);
        } finally { await reader.cancel().catch(() => {}); }
      }
      check(data.length === size);
      let crc = -1;
      for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
      check((~crc >>> 0) === u32(entry + 16));
      const decoder = data[0] === 255 ? new TextDecoder('utf-16le', {fatal:true})
        : data[0] === 254 ? new TextDecoder('utf-16be', {fatal:true}) : utf;
      const source = decoder.decode(data);
      check(!/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(source));
      check(source.split('<', 180001).length <= 180000, large);
      const doc = new DOMParser().parseFromString(source, 'application/xml');
      check(doc.documentElement && !doc.getElementsByTagNameNS('*', 'parsererror').length);
      return doc;
    }
    return { names, xml };
  }
  const tags = (node, tag) => Array.from(node.getElementsByTagNameNS('*', tag));
  function paragraph(node) {
    const parts = [];
    const stack = Array.from(node.children).reverse();
    while (stack.length) {
      const child = stack.pop(), tag = child.localName;
      if (tag === 't') parts.push(child.textContent);
      else if (tag === 'br' || tag === 'cr') parts.push('\n');
      else if (tag === 'tab') parts.push('\t');
      else if (tag !== 'p' && tag !== 'del') {
        for (let i = child.children.length - 1; i >= 0; i--) stack.push(child.children[i]);
      }
    }
    return parts.join('').trim();
  }
  async function slideOrder(zip) {
    const slides = [...zip.names.keys()].filter(s => /^ppt\/slides\/slide\d+\.xml$/.test(s));
    check(slides.length <= 120, large);
    check(slides.length > 0);
    // PowerPoint may reorder slides without renaming the XML files.
    if (!zip.names.has('ppt/presentation.xml') && !zip.names.has('ppt/_rels/presentation.xml.rels')) {
      return slides.sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
    }
    const pres = await zip.xml('ppt/presentation.xml');
    const rels = await zip.xml('ppt/_rels/presentation.xml.rels');
    const byId = new Map();
    for (const rel of tags(rels, 'Relationship')) {
      const path = rel.getAttribute('Target') || '';
      if (rel.getAttribute('TargetMode') === 'External' || !/^(?:\/ppt\/|\.\/)?slides\/slide\d+\.xml$/.test(path)) continue;
      const id = rel.getAttribute('Id');
      check(id && !byId.has(id));
      byId.set(id, path.startsWith('/') ? path.slice(1) : 'ppt/' + path.replace(/^\.\//, ''));
    }
    const order = tags(pres, 'sldId').filter(t => t.parentElement?.localName === 'sldIdLst').map(t => {
      const id = Array.from(t.attributes).find(a => a.localName === 'id' && a.namespaceURI)?.value;
      return byId.get(id);
    });
    check(order.length <= 120, large);
    check(order.length > 0 && new Set(order).size === order.length && order.every(path => slides.includes(path)));
    return order;
  }

  window.officePages = async file => {
    try {
      const name = file?.name || '';
      check(/\.(docx|pptx)$/i.test(name), 'รองรับเฉพาะไฟล์ Word (.docx) และ PowerPoint (.pptx)');
      check(file.size <= 20 * MB, large);
      const buffer = await file.arrayBuffer();
      check(buffer.byteLength <= 20 * MB, large);
      const zip = archive(buffer), pages = [];
      let chars = 0;
      function add(label, text) {
        if (!text) return;
        chars += text.length;
        check(chars <= 320000, large);
        pages.push({label: name + ' • ' + label, text});
      }
      if (/\.docx$/i.test(name)) {
        const doc = await zip.xml('word/document.xml');
        const body = tags(doc, 'body')[0];
        check(body);
        const paras = tags(body, 'p');
        check(paras.length <= 1000, large);
        paras.forEach((p, i) => add('ย่อหน้า ' + (i + 1), paragraph(p)));
      } else {
        const order = await slideOrder(zip);
        for (let i = 0; i < order.length; i++) {
          const slide = await zip.xml(order[i]);
          add('สไลด์ ' + (i + 1), tags(slide, 'p').map(paragraph).filter(Boolean).join('\n'));
        }
      }
      check(pages.length, 'ไม่พบข้อความที่อ่านได้ในเอกสารนี้ กรุณาวางข้อความจากเอกสารโดยตรง');
      return pages;
    } catch (e) {
      throw e instanceof ReadError ? e : new ReadError(invalid);
    }
  };
})();
