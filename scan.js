/* Local keyword checklist. A hit points to wording for human review only.
   Render loc and quote as plain text, never as HTML. */
(function () {
  'use strict';

  // Remove PDF layout artifacts while preserving word boundaries in English.
  // Thai PDFs may put a space between any pair of letters or vowel marks.
  const gaps = /[\s\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/gu;
  const thai = /[\u0e01-\u0e4e]/u;
  const reduce = value => value.normalize('NFKC')
    .replace(/[\u0e48-\u0e4b]/gu, '') // frequently lost or reordered tone marks
    .replace(/[๐-๙]/gu, d => String(d.charCodeAt(0) - 0x0e50));

  // A compact index maps matches back to unmodified source excerpts.
  function indexPage(raw) {
    const map = new Uint32Array(raw.length + 1);
    let value = '', previous = '', gapStart = -1;
    const offsets = [];
    const append = (s, index) => {
      for (let i = 0; i < s.length; ++i) {
        const at = value.length + i;
        if (at < map.length) map[at] = index;
        else offsets.push(index);
      }
      value += s;
    };
    for (let i = 0; i < raw.length;) {
      const c = String.fromCodePoint(raw.codePointAt(i));
      const start = i;
      i += c.length;
      if (/\s/u.test(c)) {
        if (gapStart < 0) gapStart = start;
        continue;
      }
      if (/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/u.test(c)) continue;
      const next = c.charCodeAt(0) < 128 || /[\u0e01-\u0e32\u0e34-\u0e47\u0e4c-\u0e4e]/u.test(c) ? c : reduce(c);
      if (!next) continue;
      if (gapStart >= 0 && previous && !(thai.test(previous) && thai.test(next))) append(' ', gapStart);
      gapStart = -1;
      append(next, start);
      previous = next;
    }
    const at = i => i >= value.length ? raw.length : i < map.length ? map[i] : offsets[i - map.length];
    function excerpt(hit) {
      const begin = at(hit.index);
      const end = at(hit.index + hit[0].length);
      let left = Math.max(0, begin - 32);
      let right = Math.min(raw.length, begin + 112, Math.max(end + 40, begin + 66));
      if (left && /[\udc00-\udfff]/u.test(raw[left])) left--;
      if (right < raw.length && /[\udc00-\udfff]/u.test(raw[right])) right++;
      const sample = raw.slice(left, right).replace(gaps, ' ').trim();
      return (left ? '…' : '') + sample + (right < raw.length ? '…' : '');
    }
    return { value, excerpt };
  }

  const rules = [
    ['A', 'กลไกหรือหลักการทางวิทยาศาสตร์',
      /กลไก|หลักการ(?:ทำงาน|ทาง|และเหตุผล)|ทฤษฎี|ปฏิกิริยา|การยับยั้ง|จลนพลศาสตร์|การถ่ายเท|การเปลี่ยนรูปพลังงาน|\b(?:mechanisms?|theor(?:y|ies|etical)|reaction[s]?|kinetics|inhibition|principles?|energy transfer)\b/,
      'อธิบายว่าตัวแปรต้นเปลี่ยนผลที่วัดอย่างไร แล้วแยกกลไกที่มีหลักฐานตรงออกจากกลไกที่คาดไว้'],
    ['A', 'ปริมาณและหน่วยวัด',
      /(?:\d|\))\s*(?:%|°\s*[cf]|(?:n|μ|m|k|c)?(?:g|l|m|mol|hz|w|v|pa|j|s|a)\b|u\s*\/\s*(?:g|ml)|ppm\b|ppb\b|นาที|ชั่วโมง|วินาที|องศา|กรัม|ลิตร|เมตร|มิลลิ|ไมโคร|กิโล)|หน่วยวัด|หน่วยที่ใช้|\b(?:units? of measurement|si units?)\b/,
      'จับคู่ตัวเลขกับหน่วยทุกค่า ระบุฐานของร้อยละและตัวหาร เช่น ปริมาณต่อมวลแห้งหรือต่อปริมาตร'],
    ['A', 'สูตรและวิธีคำนวณ',
      /สมการ|สูตร(?:คำนวณ|ที่ใช้|การคำนวณ)|วิธีคำนวณ|การคำนวณ|การเจือจาง|อัตราส่วน|อัตราการเปลี่ยนแปลง|c\s*1\s*v\s*1\s*=\s*c\s*2\s*v\s*2|\b[a-zμΔ]\w{0,8}\s*=\s*[-+(\wΔ]{1,12}\s*[+*/÷×−^-]|\b(?:equations?|formulas?|calculat(?:e|ion|ions)|dilution[s]?|ratios?)\b/,
      'ระบุความหมายและหน่วยของตัวแปร ลองแทนค่าจริงหนึ่งตัวอย่างแล้วตรวจหน่วยของผลลัพธ์และตัวคูณการเจือจางถ้ามี'],
    ['A', 'วิธีวัดและการสอบเทียบ',
      /วิธี(?:การ)?(?:ตรวจ)?วัด|ตรวจวัด|ชุดทดสอบ|กราฟมาตรฐาน|สารมาตรฐาน|สอบเทียบ|แบลงก์|เครื่อง(?:วัด|ชั่ง)|สเปกโตร|ความแม่นยำ|\b(?:assays?|calibrat(?:ion|ed|e)|standard curves?|blanks?|spectrophotomet\w*|measurement methods?|sensors?|accuracy)\b/,
      'ตรวจว่าวิธีวัดแยกสิ่งที่สนใจจากสัญญาณรบกวนได้หรือไม่ ระบุวิธีตรวจสอบเครื่องมือ ช่วงวัด และค่าพื้นหลังที่เกี่ยวข้อง'],

    ['B', 'กลุ่มควบคุมและตัวเปรียบเทียบ',
      /(?:ชุด|กลุ่ม|ตัวแปร|สภาวะ)ควบคุม|กลุ่มเปรียบเทียบ|ชุดเปรียบเทียบ|วิธีมาตรฐาน|ตัวเปรียบเทียบ|\b(?:controls?|controlled conditions?|comparators?|baseline[s]?|reference groups?|placebo[s]?)\b/,
      'ระบุกลุ่มอ้างอิงที่ตอบคำถามได้ตรงจุด และตรวจว่าทุกกลุ่มต่างกันเฉพาะปัจจัยที่ตั้งใจทดสอบ'],
    ['B', 'หน่วยทดลองและจำนวนซ้ำ',
      /หน่วยทดลอง|หน่วยตัวอย่าง|จำนวนตัวอย่าง|ขนาดตัวอย่าง|จำนวนซ(?:ำ|า)|(?:ทดลอง|วัด|ทำ|ทา|อิสระ|เก็บตัวอย่าง)ซ(?:ำ|า)|\d+\s*(?:ซ(?:ำ|า)|ชุดทดลอง)|\bn\s*=\s*\d+|\b(?:replicat(?:e[s]?|ion[s]?)|repeats?|experimental units?|sample size[s]?|independent samples?)\b/,
      'ระบุหน่วยที่รับการจัดกลุ่มอย่างอิสระ แยกจำนวนหน่วยเหล่านี้ออกจากจำนวนครั้งที่อ่านค่าซ้ำจากตัวอย่างเดิม'],
    ['B', 'การสุ่มและปัจจัยกวน',
      /การสุ่ม|สุ่ม(?:ตัวอย่าง|จัด|แบ่ง|ลำดับ|ตำแหน่ง|อย่าง|ภายใน)|จัดบล็อก|แบบบล็อก|ปัจจัยกวน|ตัวแปร(?:กวน|แทรกซ้อน)|ปกปิด|\b(?:crd|rcbd|random(?:ly|i[sz]\w*)?|block(?:s|ing|ed)?|confound\w*|blind(?:ing|ed)?)\b/,
      'อธิบายวิธีสุ่มและควบคุมแหล่งความต่าง เช่น ตำแหน่ง วัน หรือรุ่นวัตถุดิบ ถ้าจัดบล็อกให้สะท้อนบล็อกในการวิเคราะห์'],
    ['B', 'สถิติและความไม่แน่นอน',
      /สถิติ|ค่าเฉลี่ย|ส่วนเบี่ยงเบนมาตรฐาน|ความแปรปรวน|ช่วงความเชื่อมั่น|ขนาดอิทธิพล|การถดถอย|\b(?:anova|ancova|sd|mean|median|statistics?|statistical|regression|mixed[ -]effects?|confidence intervals?|t[ -]tests?|effect size|p[ -]value[s]?)\b|\bp\s*[<≤>]\s*0?\.\d+/,
      'เลือกสถิติให้ตรงกับชนิดข้อมูลและความสัมพันธ์ระหว่างตัวอย่าง ระบุขนาดผลและช่วงความเชื่อมั่นเมื่อเหมาะสม'],

    ['C', 'คำถามวิจัยและสมมติฐาน',
      /คำถาม(?:การ)?วิจัย|โจทย์วิจัย|วัตถุประสงค์|สมมติฐาน|สมมุติฐาน|\b(?:research questions?|objectives?|hypothes(?:is|es|i[sz]e)|aims?)\b/,
      'จับคู่วัตถุประสงค์แต่ละข้อกับผลที่วัดได้ ระบุว่าผลแบบใดจะทำให้ต้องทบทวนสมมติฐาน'],
    ['C', 'การอ้างอิงและบรรณานุกรม',
      /บรรณานุกรม|เอกสารอ้างอิง|อ้างอิง(?:โดย|จาก)|\b(?:references?|bibliography|et al\.|doi\b)|\b10\.\d{4,9}\/\S+|[,(]\s*(?:19|20|25|26)\d{2}[a-z]?\s*\)/,
      'เปิดต้นฉบับเพื่อตรวจว่ารองรับข้อความนั้นจริง แล้วจับคู่ผู้แต่งและปีกับรายการท้ายเล่มตาม APA 7'],
    ['C', 'ช่องว่างของงานเดิมและความใหม่',
      /ความ(?:แปลก)?ใหม่|นวัตกรรม|ช่องว่าง(?:งานวิจัย|การวิจัย|ของงาน|ทาง)|งาน(?:วิจัย)?(?:ก่อนหน้า|ที่เกี่ยวข้อง|เดิม)|ข้อจำกัดของวิธีเดิม|\b(?:novelty|novel|innovation[s]?|(?:research|knowledge) gaps?|prior (?:work|studies|research)|related work|previous studies|literature review)\b/,
      'เทียบกับงานที่ใกล้ที่สุดทั้งคำถาม วิธี และผลที่วัด ระบุข้อแตกต่างที่ตรวจสอบได้และเหตุผลที่ความต่างนั้นสำคัญ'],
    ['C', 'ขอบเขตข้อสรุปและหลักฐาน',
      /ข้อจำกัด|ขอบเขต|สรุปผล|ผลการทดลอง|ผลการศึกษา|ผลที่คาด|อภิปรายผล|ข้อสรุป|\b(?:limitations?|conclusions?|discussion|results?|expected outcomes?|scope|findings?)\b/,
      'โยงข้อสรุปกลับไปยังตารางหรือรูปที่รองรับ ในข้อเสนอให้แยกผลที่คาดไว้จากผลที่วัดแล้วและข้อมูลจำลอง'],

    ['D', 'ต้นทุนและความคุ้มค่า',
      /ต้นทุน|ค่าใช้จ่าย|งบประมาณ|ราคาต่อ|ความคุ้มค่า|จุดคุ้มทุน|บาท(?:ต่อ|\/)|\b(?:costs?|budget|pricing|break[ -]?even|economic[s]?|unit price)\b/,
      'กำหนดหน่วยเปรียบเทียบเดียวกัน รวมค่าวัสดุ เวลา และของเสีย แล้วเทียบกับวิธีเดิมโดยใช้ราคาและผลได้ที่ตรวจสอบได้'],
    ['D', 'ความปลอดภัยและการจัดการของเสีย',
      /ความปลอดภัย|ความเสี่ยง|การกำจัด|ของเสีย|อันตราย|จริยธรรม|\b(?:safety|risks?|disposal|waste|hazard\w*|sds|msds|ethics?|ppe)\b/,
      'จับคู่ความเสี่ยงของวัสดุและขั้นตอนจริงกับวิธีป้องกัน ผู้กำกับดูแล และการจัดการของเสียที่เหมาะกับงาน'],
    ['D', 'ความคงตัวและการใช้ซ้ำ',
      /ความ(?:คงตัว|เสถียร|ทนทาน|สม่ำเสมอ)|อายุ(?:การ)?(?:เก็บ|ใช้งาน)|ระยะเวลา(?:การ)?เก็บรักษา|การใช้ซ้ำ|ทดสอบซ้ำ|\b(?:stability|shelf[ -]?life|durability|reliability|reusability|repeatability|reproducibility|robustness)\b/,
      'ถ้าเกี่ยวข้อง ให้กำหนดช่วงทดสอบ สภาพเก็บหรือใช้งาน และเกณฑ์ที่ยังยอมรับได้ พร้อมตรวจความต่างระหว่างรุ่น'],
    ['D', 'ความเป็นไปได้และการขยายผล',
      /ความเป็นไปได้|การประยุกต์|ประยุกต์ใช้|ใช้งานจริง|ใช้จริง|การนำไปใช้|ขยายผล|ขยายขนาด|นำร่อง|ระดับอุตสาหกรรม|แผนการดำเนินงาน|\b(?:feasibility|scalability|scale[ -]?up|applications?|implementation|pilot|real[ -]world|timeline|practical use)\b/,
      'ระบุผู้ใช้ เงื่อนไขใช้งานจริง และทรัพยากรที่เข้าถึงได้ กำหนดเกณฑ์ผ่านก่อนเสนอให้ขยายขนาด']
  ].map(([judge, name, pattern, tip]) => ({
    judge, name, tip, pattern: new RegExp(reduce(pattern.source), 'iu')
  }));

  window.scanProject = function scanProject(pages) {
    const checks = rules.map(({ name, judge, tip }) => ({
      name, judge, found: false, loc: '', quote: '', tip
    }));
    let remaining = checks.length;
    for (const page of Array.isArray(pages) ? pages : []) {
      if (!remaining) break;
      if (typeof page?.text !== 'string' || !page.text.trim()) continue;
      const { value, excerpt } = indexPage(page.text);
      for (let i = 0; i < rules.length; i++) {
        if (checks[i].found) continue;
        const hit = rules[i].pattern.exec(value);
        if (!hit) continue;
        checks[i].found = true;
        checks[i].loc = typeof page.label === 'string' ? page.label : '';
        checks[i].quote = excerpt(hit);
        --remaining;
      }
    }
    return { checks };
  };
})();
