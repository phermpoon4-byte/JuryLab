/* Invoke load() only after the user opts in. WebLLM caches public model files
   through the browser. User text is passed only to the in-page model. */
window.LocalEngine = (() => {
  'use strict';
  const runtimeURL = 'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.js';
  const contextSize = 6144;
  const budget = contextSize - 128; // reserve the chat template, stop and empty thinking tokens
  const fields = ['points', 'quote', 'feedback', 'target', 'follow'];
  const oralSchema = JSON.stringify({
    type: 'object',
    properties: {
      points: {type: 'array', items: {type: 'integer', enum: [0,1,2]}, minItems: 5, maxItems: 5},
      quote: {type:'string'}, feedback: {type:'string'}, target: {type:'string'}, follow: {type:'string'}
    },
    required: fields, additionalProperties: false
  });
  // WebLLM 0.2.89 needs an explicit JSON schema string for its grammar compiler.
  const objectSchema = JSON.stringify({type:'object', additionalProperties:true});
  const cancelled = 'หยุดการทำงานของ AI บนเครื่องแล้ว';
  const tooLong = 'ข้อความยาวเกินความจุของ AI บนเครื่อง กรุณาย่อคำตอบหรือเลือกข้อความจากโครงงานให้น้อยลง';
  class LocalError extends Error {}
  let engine, pending, loading, running, clearing, version = 0;
  async function adapter() {
    if (!window.isSecureContext || !navigator.gpu || typeof WebAssembly === 'undefined') return null;
    const device = await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
    if (!device) return null;
    const limits = device.limits;
    // Minimum limits checked by this version's WebGPU backend before loading.
    if (limits && (limits.maxBufferSize < 268435456 || limits.maxStorageBufferBindingSize < 134217728 ||
        limits.maxComputeWorkgroupStorageSize < 32768 || limits.maxStorageBuffersPerShaderStage < 10)) return null;
    return device;
  }
  async function available() {
    try { return !!(engine || await adapter()); }
    catch { return false; }
  }
  function explain(error, stage) {
    if (error instanceof LocalError) return error;
    const msg = String(error?.message || '');
    if (/quota|disk space|storage full/i.test(msg))
      return new LocalError('พื้นที่เก็บโมเดลไม่พอ กรุณาเพิ่มพื้นที่ว่างในเบราว์เซอร์แล้วลองใหม่');
    if (/context window|prompt.*long|tokens.*exceed/i.test(msg)) return new LocalError(tooLong);
    if (/out of memory|device lost|gpu|buffer size|allocation/i.test(msg))
      return new LocalError('หน่วยความจำหรือความสามารถของ GPU อาจไม่พอ กรุณาปิดแท็บอื่นแล้วลองใหม่หรือเปลี่ยนเครื่อง');
    return new LocalError(stage === 'load'
      ? 'โหลด AI บนเครื่องไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ต พื้นที่ว่าง และการอนุญาตให้ดาวน์โหลดไฟล์โมเดล'
      : 'AI บนเครื่องประมวลผลไม่สำเร็จ กรุณาลองใหม่ด้วยข้อความสั้นลงหรือโหลดโมเดลใหม่');
  }
  async function release(instance) {
    try { await instance?.unload(); } catch { /* device may already have been lost */ }
  }
  async function load(onprogress) {
    if (clearing) await clearing;
    if (engine) { onprogress?.(100); return; }
    if (loading) return loading;
    const session = version;
    let pct = -1;
    function report(value) {
      const n = Math.max(0, Math.min(100, Math.round(Number(value))));
      if (session === version && Number.isFinite(n) && n > pct) {
        pct = n;
        if (typeof onprogress === 'function') onprogress(n);
      }
    }
    loading = (async () => {
      let next;
      try {
        report(0);
        const device = await adapter().catch(() => null);
        if (session !== version) throw new LocalError(cancelled);
        if (!device) throw new LocalError('เครื่องนี้ยังใช้ WebGPU สำหรับโมเดลนี้ไม่ได้ ลองเปิดผ่าน HTTPS บนเบราว์เซอร์ที่รองรับ WebGPU และเปิดการเร่งด้วยฮาร์ดแวร์');
        const id = device.features.has('shader-f16') ? 'Qwen3-1.7B-q4f16_1-MLC' : 'Qwen3-1.7B-q4f32_1-MLC';
        const { MLCEngine } = await import(runtimeURL);
        if (session !== version) throw new LocalError(cancelled);
        next = pending = new MLCEngine({
          logLevel:'silent',
          initProgressCallback: value => report(Math.min(99, value.progress * 100))
        });
        await next.reload(id, {context_window_size: contextSize});
        if (session !== version) throw new LocalError(cancelled);
        engine = next;
        report(100);
      } catch (e) {
        if (engine === next) engine = undefined;
        await release(next);
        throw session === version ? explain(e, 'load') : new LocalError(cancelled);
      } finally { pending = undefined; }
    })();
    try { await loading; } finally { loading = undefined; }
  }
  async function send(input, maxTokens = 768) {
    if (!engine || clearing) throw new LocalError('กรุณาโหลด AI บนเครื่องก่อนเริ่มประเมิน');
    if (running) throw new LocalError('AI กำลังประเมินคำตอบก่อนหน้า กรุณารอสักครู่');
    const { system = '', user, schema: provided } = input || {};
    if (typeof system !== 'string' || typeof user !== 'string' || !user.trim())
      throw new LocalError('กรุณาใส่ข้อความสำหรับประเมินก่อน');
    if (system.length + user.length > 32768 || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens >= budget)
      throw new LocalError(tooLong);
    const current = engine, session = version;
    running = (async () => {
      try {
        const tokens = (await current.tokenize(system)).length + (await current.tokenize(user)).length;
        if (tokens + maxTokens > budget) throw new LocalError(tooLong);
        if (session !== version) throw new LocalError(cancelled);
        let schema = fields.every(k => system.includes(k)) ? oralSchema : objectSchema;
        if (provided != null) {
          try {
            const parsed = typeof provided === 'string' ? JSON.parse(provided) : provided;
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new TypeError();
            schema = JSON.stringify(parsed);
            if (schema.length > 20000) throw new RangeError();
          } catch { throw new LocalError('โครงสร้างคำตอบ JSON ไม่ถูกต้องหรือมีขนาดใหญ่เกินไป'); }
        }
        const result = await current.chat.completions.create({
          messages: [...(system ? [{role:'system', content:system}] : []), {role:'user', content:user}],
          response_format:{type:'json_object',schema},
          extra_body:{enable_thinking:false},
          temperature:0.3, top_p:0.9, stream:false, max_tokens:maxTokens
        });
        const choice = result?.choices?.[0];
        if (session !== version || choice?.finish_reason === 'abort') throw new LocalError(cancelled);
        // Qwen3 may emit its empty disabled-thinking prefix before the JSON.
        const text = String(choice?.message?.content ?? '').replace(/^\s*<think>\s*<\/think>\s*/u,'').trim();
        let parsed;
        try { parsed = JSON.parse(text); } catch { /* validated below */ }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
          throw new LocalError(choice?.finish_reason === 'length'
            ? 'คำตอบของ AI ยาวเกินขีดจำกัดและถูกตัด กรุณาลองใหม่ด้วยประเด็นสั้นลง'
            : 'AI บนเครื่องส่งคำตอบไม่ครบตามรูปแบบ กรุณาลองประเมินอีกครั้ง');
        return text;
      } catch (e) { throw session === version ? explain(e, 'send') : new LocalError(cancelled); }
      finally { try { await current.resetChat(); } catch { /* device lost */ } }
    })();
    try { return await running; } finally { running = undefined; }
  }
  function unload() {
    if (clearing) return clearing;
    ++version;
    const current = engine;
    engine = undefined;
    clearing = (async () => {
      try { current?.interruptGenerate(); } catch { /* already stopped */ }
      if (pending && pending !== current) await release(pending);
      await Promise.allSettled([running, loading]);
      await release(current);
    })().finally(() => { clearing = undefined; });
    return clearing;
  }
  function interrupt(){ try { if (running) engine?.interruptGenerate(); } catch {} }
  return Object.freeze({ available, load, send, unload, interrupt });
})();
