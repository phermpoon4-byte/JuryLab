'use strict'
const aiName=kind=>kind==='device'?'Qwen3 บนอุปกรณ์':'GPT-5.4 nano ผ่าน Puter'
let puterLoad,aiRun=null,aiResume=null,aiSession=null,authSerial=0
const reportAllowed=()=>files.length>0&&!busy
const readPages=()=>files.flatMap(f=>f.pages).filter(p=>p.text.trim().length>0)
const aiBtn=(t,id,icon='Sparkles',cls='btn primary')=>btn(t,'ai-'+id,icon,cls)
function loadCloud(){
 if(window.puter?.ai)return Promise.resolve()
 if(puterLoad)return puterLoad
 puterLoad=new Promise((yes,no)=>{
  const s=document.createElement('script')
  const reject=()=>{clearTimeout(timer);s.remove();puterLoad=null;no(Error('โหลด Puter ไม่สำเร็จ โปรดตรวจเครือข่าย การอนุญาตสคริปต์ หรือเลือก AI บนอุปกรณ์'))}
  const timer=setTimeout(reject,25000)
  s.src='https://js.puter.com/v2/';s.async=true;s.referrerPolicy='no-referrer';s.onload=()=>{clearTimeout(timer);window.puter?.ai?yes():reject()};s.onerror=reject;document.head.append(s)
 })
 return puterLoad
}
const publicFail=e=>{
 const msg=String(e?.message||e?.error?.message||e?.code||e?.error||e||'')
 if(/quota|fund|credit|insufficient|payment|allowance|usage.limit|balance|billing/i.test(msg))return 'โควตา AI ไม่เพียงพอ ตรวจการใช้งานในบัญชี Puter หรือเลือก AI บนอุปกรณ์'
 if(/rate.limit|429|too many/i.test(msg))return 'ส่งคำขอถี่เกินไป กรุณารอสักครู่แล้วลองอีกครั้ง'
 if(/auth|popup|blocked|login|sign.in|permission/i.test(msg))return 'ยังเชื่อมบัญชีไม่ได้ โปรดเปิดใน Safari หรือ Chrome อนุญาตหน้าต่างเข้าสู่ระบบ แล้วลองอีกครั้ง'
 if(/context.length|too long|token limit|context window/i.test(msg))return 'ข้อความเกินบริบทของโมเดล โปรดแบ่งเอกสารหรือลดความยาวคำตอบ'
 if(/GPU|wasm|device lost|adapter/i.test(msg))return 'อุปกรณ์นี้ยังเปิดโมเดลในเครื่องไม่ได้ โปรดลองเบราว์เซอร์ที่รองรับ WebGPU หรือเลือก AI ผ่านบัญชี'
 if(/[ก-๙]/.test(msg))return msg.slice(0,300)
 return 'เชื่อมต่อ AI ไม่สำเร็จ โปรดตรวจเครือข่าย บัญชี และสิทธิ์ใช้โมเดล ข้อมูลที่กรอกยังอยู่ในแท็บนี้'
}
const timeLimit=(promise,ms)=>new Promise((resolve,reject)=>{let timeout=setTimeout(()=>reject(Error('รอ AI นานเกินไป คำขอเดิมอาจยังใช้โควตาอยู่ โปรดรอก่อนลองอีกครั้ง')),ms);Promise.resolve(promise).then(resolve,reject).finally(()=>clearTimeout(timeout))})
async function sendAI(service,request){
 if(service.kind==='device')return LocalEngine.send(request,request.maxTokens)
 if(!window.puter?.auth?.isSignedIn())throw Error('กรุณาเชื่อมบัญชี Puter อีกครั้ง')
 const reply=await timeLimit(puter.ai.chat([{role:'system',content:request.system},{role:'user',content:request.user}],{
 model:service.id,normalize:true,stream:false,max_tokens:request.maxTokens,reasoning_effort:'low',fallback:false,
 outputFormat:{type:'json_schema',name:'jurylab_'+request.key,schema:request.schema,strict:true}
 }),240000)
 if(reply?.error)throw reply.error
 if(reply?.message?.refusal)throw Error('AI ไม่สามารถประเมินคำขอนี้ได้ โปรดตรวจเนื้อหาหรือใช้การประเมินด้วยตนเอง')
 if(reply?.finish_reason&&reply.finish_reason!=='stop')throw Error('โมเดลส่งผลไม่ครบ ลองลดขนาดเอกสารก่อนประเมินใหม่')
 if(!reply?.message?.content)throw Error('ไม่ได้รับข้อความจาก AI โปรดลองใหม่อีกครั้ง')
 return reply.message.content
}
function aiOptions(purpose='report'){
 if(aiRun)return toast('กรุณารอผลคำขอเดิมก่อน')
 if(purpose==='report'&&!reportAllowed())return fail('เพิ่มไฟล์หรือวางข้อความก่อน หรือกดลองใช้ตัวอย่าง')
 if(purpose==='oral')stopClock()
 authSerial++
 const trial=purpose==='oral'
 const res=aiResume&&aiResume.version===version&&!trial?`<div class="hint">ทำไว้แล้ว ${aiResume.pipeline.step} จาก ${aiResume.pipeline.length} ขั้นบน ${esc(aiName(aiResume.kind))} เลือกวิธีเดิมเพื่อทำต่อ</div>`:''
 modal(trial?'ซ้อมตอบกับกรรมการ AI':'ตรวจและให้คะแนนด้วย AI',`<p>${trial?'ตอบทีละข้อ รับคะแนน 0–10 พร้อมเหตุผล และถามขยี้ต่อจากคำตอบจริงได้หลายรอบ':'ตรวจข้อความที่อ่านได้ทั้ง '+files.length+' เอกสาร จัดรายงาน 6 ส่วน พร้อมคะแนนจำลอง 100 คะแนนและคำถามเฉพาะงาน 20 ข้อ'}</p>
 ${res}<div class="aiChoices">
 <button data-act="ai-service:device:${purpose}"><span class="bigIcon">${ic('ShieldCheck',24)}</span><span><strong>AI บนอุปกรณ์</strong><small>เก็บข้อความในเครื่อง ใช้ WebGPU และดาวน์โหลดโมเดลประมาณ 1 GB ครั้งแรก เหมาะกับคอมพิวเตอร์</small></span></button>
 <button data-act="ai-service:cloud:${purpose}"><span class="bigIcon">${ic('Sparkles',24)}</span><span><strong>เชื่อมบัญชี Puter</strong><small>ใช้ GPT-5.4 nano ผ่านคลาวด์ ส่งข้อความให้ผู้ให้บริการ ใช้โควตาบัญชีของคุณและอาจมีค่าใช้จ่าย</small></span></button></div>
 <div class="small muted space">${trial?'ใช้แนวตอบเป็นตัวช่วยฝึกเท่านั้น':'ผลประเมินเป็นการจำลอง ควรทวนตัวเลข การตีความ และแหล่งอ้างอิงกับต้นฉบับอีกครั้ง'}</div>`)
}
async function chooseService(kind,purpose){
 const token=++authSerial,local=kind==='device',oralMode=purpose==='oral'
 const sameJob=!oralMode&&aiResume?.version===version&&aiResume?.kind===kind
 const unread=oralMode?0:files.reduce((n,f)=>n+f.empty,0)
 const summary=oralMode?'ข้อมูลการแข่งขัน คำถาม คำตอบของคุณ บทสนทนาที่เกี่ยวข้อง และข้อความอ้างอิงบางส่วนจากรายงาน':'ข้อความที่อ่านได้จากเอกสารที่เลือก ข้อมูลการแข่งขัน และข้อสังเกตจากแต่ละขั้น'
 const steps=oralMode?1:(sameJob?aiResume.pipeline.length-aiResume.pipeline.step:JuryAI.build({pages:readPages(),meta,local}).length)
 modal(local?'ใช้ AI บนอุปกรณ์':'เชื่อม AI ผ่าน Puter',`<div class="hint"><b>${esc(aiName(kind))}</b><br>${oralMode?'ส่งประเมินทีละคำตอบ ใช้ 1 คำขอต่อครั้ง':'ใช้ประมาณ '+steps+' คำขอสำหรับการประเมิน'+(sameJob?'ที่เหลือ':'ครั้งนี้')}</div>
 <p class="space small">${local?'โมเดลและไลบรารีมาจาก WebLLM และ Hugging Face เครื่องจะประมวลผล'+summary+'ในเบราว์เซอร์ ระยะเวลาขึ้นกับอุปกรณ์ แนะนำให้มีหน่วยความจำกราฟิกว่าง 4 GB ใช้ Wi-Fi และเปิดแท็บค้างไว้':'เมื่อกดเริ่ม ระบบส่ง'+summary+'ไปยัง Puter และผู้ให้บริการโมเดล ใช้โควตาแยกจาก ChatGPT กรุณาลบชื่อ ข้อมูลส่วนตัว และเนื้อหาที่ห้ามเปิดเผยก่อนส่ง'} </p>
 ${!local?`<div class="flex small"><a href="https://docs.puter.com/user-pays-model/" rel="noopener noreferrer" target="_blank" class="textBtn">การใช้โควตา</a><a href="https://puter.com/privacy" rel="noopener noreferrer" target="_blank" class="textBtn">นโยบายข้อมูลของ Puter</a></div>`:''}
 ${unread?`<div class="hint warn">มี ${unread} ส่วนที่อ่านข้อความไม่ได้ ระบบจะไม่ตรวจส่วนเหล่านี้</div>`:''}
 ${!oralMode&&files.reduce((n,f)=>n+f.chars,0)<200?'<div class="hint warn space">ข้อความสั้นมาก AI อาจเสนอจุดแก้ได้น้อยกว่า 3 จุด คะแนนจะสะท้อนเฉพาะข้อความที่ให้</div>':''}
 ${!oralMode&&report&&isWorked()?'<div class="hint warn space">รายงานใหม่จะแทนรายงานที่เปิดอยู่เมื่อประเมินสำเร็จ หากต้องการเก็บฉบับเดิมให้บันทึกก่อน</div>':''}
 <div id="serviceState" class="small space" role="status"></div><div class="flex actions">${aiBtn('เลือกวิธีอื่น','options:'+purpose,'','btn')}<button id="authBtn" class="btn primary">${local?'โหลดโมเดล':'เชื่อมต่อ Puter'}</button></div>`)
 const state=$('#serviceState'),button=$('#authBtn')
 const active=()=>token===authSerial&&dialog.open&&state.isConnected
 const service={kind}
 function ready(){
  if(!active())return
  state.textContent='พร้อมใช้งาน • ยังไม่ได้ส่งเนื้อหา'
  button.disabled=false;button.textContent=oralMode?'เริ่มซ้อมกับ AI':sameJob?'ตรวจต่อจากเดิม':'เริ่มตรวจ 6 ส่วน'
  button.onclick=()=>{if(!active())return;closeModal();if(oralMode){startOralAI(service);return}runAIReport(service,sameJob)}
 }
 async function identify(){
   state.textContent='ตรวจสอบโมเดลที่เปิดให้ใช้…'
   const list=await timeLimit(puter.ai.listModels(),25000)
   const model=list.find(v=>v.id==='gpt-5.4-nano')||list.find(v=>v.id==='openai/gpt-5.4-nano'||v.aliases?.includes('gpt-5.4-nano'))
   if(!model)throw Error('บัญชีนี้ไม่พบ GPT-5.4 nano โปรดเปลี่ยนเป็น AI บนอุปกรณ์')
   service.id=model.puterId||model.id;ready()
 }
 function signIn(){
   const a=window.puter.auth
   if(a.isSignedIn())return identify()
   state.textContent='กดเข้าสู่ระบบในหน้าต่าง Puter แล้วกลับมาที่นี่'
   button.disabled=false;button.textContent='เข้าสู่ระบบ Puter'
   button.onclick=async()=>{button.disabled=true;try{await a.signIn({attempt_temp_user_creation:false});if(active()&&a.isSignedIn())await identify();else throw Error('auth')}catch(e){button.disabled=false;state.textContent=publicFail(e)}}
 }
 button.onclick=async()=>{
   button.disabled=true
   try{
    if(local){
      if(!await LocalEngine.available())throw Error('WebGPU')
      state.textContent='เริ่มดาวน์โหลดโมเดล…'
      await LocalEngine.load(pct=>{if(active())state.textContent='กำลังเตรียมโมเดลบนอุปกรณ์ '+pct+'%'})
      ready()
    }else{
      state.textContent='กำลังเชื่อมบริการ…';await loadCloud()
      if(active())await signIn()
    }
   }catch(e){if(active()){state.textContent=publicFail(e);button.disabled=false}}
 }
 if(local&&!await LocalEngine.available().catch(()=>false)&&active()){button.disabled=true;state.textContent='เบราว์เซอร์นี้ยังใช้ WebGPU ไม่ได้ เลือกวิธีอื่นหรือเปิดจากคอมพิวเตอร์ที่รองรับ'}
}
function cancelRun(){
 if(!aiRun)return
 const job=aiRun;job.cancelled=true;aiRun=null
 if(job.service.kind==='device'&&LocalEngine.interrupt)LocalEngine.interrupt()
}
function stopDialog(){
 cancelRun();closeModal()
 if(mode()==='practice'&&aiSession&&!aiSession.paused){aiSession.waiting=false;aiPractice()}
 else toast('หยุดขั้นถัดไปแล้ว คำขอที่ส่งไปอาจยังใช้โควตา')
}
async function runAIReport(service,restart=false){
 const v=version,pages=readPages(),kind=service.kind
 const draft=restart?aiResume:{kind,version:v,pipeline:JuryAI.build({pages,meta:{...meta},local:kind==='device'})}
 const pipeline=draft.pipeline
 aiResume=draft
 const job={service,cancelled:false};aiRun=job
 const ok=()=>!job.cancelled&&aiRun===job&&version===v
 modal('กำลังประเมินโครงงาน',`<div id="checking"><div class="between"><h3 id="stepText"></h3><b id="counter" class="purple"></b></div><div class="progress"><div id="barAI"></div></div><p class="small">${esc(aiName(kind))} · โปรดเปิดหน้านี้ไว้ ระบบจะแสดงรายงานเมื่อครบทุกส่วน</p><div class="flex actions">${aiBtn('หยุดหลังคำขอนี้','stop','Pause','btn')}</div></div>`)
 dialog.querySelector('[data-act="close"]').dataset.act='ai-stop'
 try{
  while(!pipeline.complete){
   if(!ok())return
   $('#stepText').textContent=pipeline.title;$('#counter').textContent=(pipeline.step+1)+' / '+pipeline.length;$('#barAI').style.width=(pipeline.step/pipeline.length*100)+'%'
   let req=pipeline.request()
   if(draft.reason)req.system+='\nแก้ปัญหาจากคำตอบก่อนหน้า '+draft.reason
   const raw=await sendAI(service,req)
   if(!ok())return
   try{pipeline.accept(raw,req);draft.reason=''}catch(e){draft.reason=publicFail(e);throw e}
  }
  const data=pipeline.result()
  const r={format:'JuryLab-1',title:files[0].name,meta:{...meta},names:files.map(f=>f.name),checks:scanProject(pages).checks,unread:files.flatMap(f=>f.pages.filter(p=>!p.text.trim()).map(p=>p.label)),...data,expert:true,ai:aiName(kind),reviewed:Date.now()}
  if(!validate(r))throw Error('ตรวจโครงสร้างผลลัพธ์ไม่ผ่าน กรุณาลองใหม่')
  if(!ok())return
  aiRun=null;aiResume=null;report=r;currentVersion=v;practice=null;aiSession=null;reportSection=0;filter='all';closeModal();go('report')
 }catch(e){
  if(!ok())return
  aiRun=null;modal('ยังตรวจไม่ครบทุกส่วน',`<div class="hint warn">${esc(publicFail(e))}</div><p class="space">สำเร็จแล้ว ${pipeline.step} จาก ${pipeline.length} ขั้นตอน ระบบยังไม่สรุปคะแนน ระหว่างเปิดแท็บนี้ไว้สามารถทำต่อที่ขั้นเดิมได้</p>${actions(aiBtn('เปลี่ยนวิธี','options:report','','btn'),aiBtn('ลองทำต่อ','service:'+kind+':report','RefreshCcw'))}`)
 }
}
dialog.addEventListener('cancel',e=>{if(aiRun){e.preventDefault();stopDialog()}})
dialog.addEventListener('close',()=>{if(aiRun&&!dialog.open&&!aiSession?.waiting)cancelRun()})


function startOralAI(service){
 const bank=activeBank(),i=aiSession?.paused?practice?.i||0:aiSession?.i??practice?.i??0
 if(!aiSession||aiSession.report!==report)aiSession={report,bank,i,rounds:bank.map(()=>({turns:[],draft:'',elapsed:0,started:0})),waiting:false}
 const s=aiSession;s.i=i;s.service=service;s.paused=false
 if(!s.rounds[s.i].draft&&!s.rounds[s.i].turns.length&&practice?.stage===0&&!practice.review&&s.i===practice.i)s.rounds[s.i].draft=practice.answers[0]
 go('practice')
}
function aiTimer(row,stop=false){
 if(!row)return 0
 const time=row.elapsed+(row.started?Math.floor((Date.now()-row.started)/1000):0)
 if(stop){row.elapsed=time;row.started=0;clearInterval(tick)}
 return time
}
function paintTime(row){
 const time=aiTimer(row),node=$('#aiTime');if(!node)return
 node.textContent=String(Math.floor(time/60)).padStart(2,'0')+':'+String(time%60).padStart(2,'0')
 node.classList.toggle('danger',time>45)
}
function showTurn(t,n){
 return `<div class="quote"><b>${n?'คำถามขยี้รอบ '+n:'คำถามหลัก'}</b><p class="text">${esc(t.q)}</p><div class="label spaceSm">คำตอบของคุณ${t.time?' · '+t.time+' วินาที':''}</div><p class="text">${esc(t.answer)}</p></div>
 <div class="between"><h3>ผลประเมินจาก AI</h3><strong class="total">${t.score} / 10</strong></div>
 <p class="text">${esc(t.feedback)}</p>
 <details><summary>ดูคะแนน 5 ด้าน</summary>${quality.map((label,i)=>`<p class="between small"><span>${label}</span><b>${t.points[i]} / 2</b></p>`).join('')}</details>
 <div class="hint space"><b>จุดที่ต้องตอบให้ชัดขึ้น</b><br>${esc(t.target)}</div>`
}
function aiPractice(){
 const s=aiSession;if(!s||s.paused||s.report!==report||mode()!=='practice')return
 clearInterval(tick)
 const row=s.rounds[s.i],q=s.bank[s.i],j=q.judge,turns=row.turns,last=turns.at(-1)
 const answered=s.rounds.filter(r=>r.turns.length).length,limit=s.service.kind==='device'?1200:6000
 const link=aiBtn('ฝึกด้วยตัวเอง','manual','BookOpen','btn sm')
 main.innerHTML=heading('ซ้อมตอบกับกรรมการ AI',aiName(s.service.kind)+' · '+(report?.questions?'ชุดคำถามเฉพาะโครงงาน':'ชุดคำถามฝึกทั่วไป')+' · ถามขยี้ตามคำตอบล่าสุด',link)+`<div class="grid"><section class="card oral"><div class="between"><div class="row">${portrait(j)}<div>${tag(j)}<h3>${judges[j][0]}</h3></div></div><span class="tag">ข้อ ${s.i+1} / 20</span></div>
 <div class="progress"><div style="width:${answered*5}%"></div></div>
 ${turns.length>1?`<details class="previous"><summary>ย้อนดู ${turns.length-1} คำตอบก่อนหน้า</summary>${turns.slice(0,-1).map(showTurn).join('')}</details>`:''}
 <div id="lastAI" aria-live="polite">${last?showTurn(last,turns.length-1):''}</div>
 <div class="between space"><span class="label purple">${last?'คำถามขยี้รอบ '+turns.length:'คำถามหลัก'}</span><div class="flex">${ic('Timer',18)}<b id="aiTime">00:00</b>${s.waiting?'':aiBtn(row.started?'หยุดเวลา':'จับเวลา','timer',row.started?'Pause':'Play','btn sm')}</div></div>
 <h2 class="ask">${esc(last?last.follow:q.q)}</h2>
 <textarea aria-label="คำตอบสำหรับกรรมการ AI" rows="5" id="aiAnswer" maxlength="${limit}" placeholder="พิมพ์คำตอบของคุณ ลองใช้เวลา 30–45 วินาที" ${s.waiting?'disabled':''}>${esc(row.draft)}</textarea>
 <p class="error" role="alert" id="aiError" ${row.error?'':'hidden'}>${esc(row.error||'')}</p>
 <div class="between space"><span class="small muted" role="status">${s.waiting?'กำลังประเมินและสร้างคำถามต่อ…':s.service.kind==='cloud'?'ส่งคำตอบนี้ผ่าน Puter · ใช้โควตา 1 คำขอ':'ประเมินบนอุปกรณ์นี้'}</span>
 ${s.waiting?aiBtn('หยุดรอ','cancel','Pause','btn'):aiBtn(last?'ส่งคำตอบขยี้':'ส่งให้ AI ประเมิน','answer','Send')}</div>
 <div class="between thin">${aiBtn('ลองตอบใหม่','retry','RotateCcw','textBtn')}${aiBtn(s.i===19?'สรุปการซ้อม':'ข้อถัดไป','next','','btn soft')}</div>
 ${last?`<details><summary>ทบทวนคู่มือคำตอบหลัก</summary>${guide(q)}</details>`:''}
 </section>
 <aside class="card"><h2>เลือกข้อฝึก</h2>${Object.keys(judges).map((j,k)=>`<div class="thin">${tag(j)}<div class="squares">${[0,1,2,3,4].map(n=>{let i=5*k+n;return aiBtn(i+1,'switch:'+i,'','square '+(i===s.i?'selected':s.rounds[i].turns.length?'completed':''))}).join('')}</div></div>`).join('')}
 <p class="small space">ตอบแล้ว ${answered} จาก 20 ข้อ · คะแนนใช้เพื่อซ้อม</p>${aiBtn('สรุปและดาวน์โหลดคำตอบ','summary','FileDown','textBtn space')}
 <div class="thin">${aiBtn('เปลี่ยนวิธีเชื่อม AI','options:oral','RefreshCcw','textBtn')}<p class="small spaceSm">บันทึกการซ้อมจะหายเมื่อปิดแท็บหรือเริ่มรายงานใหม่</p></div></aside></div>`
 const field=$('#aiAnswer')
 field.oninput=()=>{row.draft=field.value;row.error='';$('#aiError').hidden=true}
 if(s.waiting)$$('main button[data-act^="ai-"]').forEach(b=>b.disabled=b.dataset.act!=='ai-cancel')
 paintTime(row);if(row.started)tick=setInterval(()=>paintTime(row),250)
}
async function submitToAI(){
 const s=aiSession;if(!s||s.waiting||s.paused||s.report!==report||mode()!=='practice')return
 const row=s.rounds[s.i],q=s.bank[s.i],answer=row.draft.trim(),turns=row.turns
 const local=s.service.kind==='device'
 if(!answer||answer.length>(local?1200:6000)){
  $('#aiError').textContent=answer?'คำตอบยาวเกินกำหนด ลองย่อให้กระชับก่อนส่ง':'พิมพ์คำตอบก่อนส่งให้กรรมการประเมิน';$('#aiError').hidden=false;$('#aiAnswer').focus();return
 }
 const question=turns.at(-1)?.follow||q.q,time=aiTimer(row,true)
 const hist=turns.slice(local?-2:-5).map(t=>({q:t.q.slice(0,local?150:450),answer:t.answer.slice(0,local?220:1200),feedback:t.feedback.slice(0,local?90:350)}))
 const initial=typeof q.promptQuestion==='string'?q.promptQuestion:q.q
 if(hist.length&&turns.length===hist.length)hist[0].q=initial.slice(0,local?150:450)
 const prompt=Coach.prompt({judge:q.judge,meta:report?.meta||{},question:turns.length?question:initial,answer,history:hist,
  context:typeof q.source==='string'?q.source.slice(0,local?560:1400):'ไม่มีต้นฉบับ ใช้เกณฑ์ทั่วไปและระบุสิ่งที่ยังยืนยันไม่ได้',
  prior:(turns.length?'คำถามตั้งต้น '+initial.slice(0,220)+' • ':'')+'ข้อควรระวังจากคู่มือ '+q.trap.slice(0,local?105:400)})
 const job={service:s.service,cancelled:false};aiRun=job;s.waiting=true;row.error='';aiPractice()
 try{
   const raw=await sendAI(s.service,{...prompt,key:'oral',schema:JuryAI.schema.oral,maxTokens:local?860:1800})
   if(aiRun!==job||job.cancelled||s!==aiSession)return
   const result=Coach.normalize(JuryAI.parse(raw),answer,[...turns.map(t=>({q:t.q})),{q:initial},{q:question}])
   turns.push({...result,q:question,answer,time,engine:aiName(s.service.kind)})
   row.draft='';row.elapsed=0
 }catch(e){if(!job.cancelled)row.error=publicFail(e)}
 finally{
   if(aiRun===job){aiRun=null;s.waiting=false;aiPractice()
    if(mode()==='practice')$(row.error?'#aiError':'#lastAI')?.scrollIntoView({block:'start',behavior:'smooth'})}
 }
}
function aiRecap(download=false){
 const all=aiSession.rounds.flatMap(r=>r.turns)
 const summary=all.length?'ประเมินแล้ว '+all.length+' คำตอบ · เฉลี่ย '+(all.reduce((a,t)=>a+t.score,0)/all.length).toFixed(1)+' / 10':'ยังไม่มีคำตอบที่ประเมินแล้ว'
 if(!download)return modal('สรุปการซ้อมกับ AI',`<h3>${esc(summary)}</h3><p class="small space">นับทั้งคำถามหลักและคำถามขยี้ทุกครั้งที่ส่ง ควรตรวจคำแนะนำกับต้นฉบับก่อนใช้</p>${actions(btn('ฝึกต่อ','close'),all.length?aiBtn('ดาวน์โหลดคำตอบ','download','Download'):'')}`)
 const out=['# JuryLab • การซ้อมกับกรรมการ AI',summary]
 aiSession.rounds.forEach((r,i)=>r.turns.forEach((t,n)=>out.push('## Judge '+aiSession.bank[i].judge+' · ข้อ '+(i+1)+(n?' ขยี้รอบ '+n:' คำถามหลัก'),t.q,'คำตอบของคุณ  '+t.answer,t.engine+' • '+t.score+' / 10',...quality.map((name,k)=>name+'  '+t.points[k]+' / 2'),t.feedback,'ควรเพิ่มเติม  '+t.target,'คำถามต่อ  '+t.follow)))
 saveText('JuryLab-AI-Practice.md',out.join('\n\n'));closeModal()
}
function pauseAI(){
 const s=aiSession;if(!s||s.paused)return
 aiTimer(s.rounds[s.i],true)
 if(s.waiting){cancelRun();s.waiting=false}
}
function resetAI(){pauseAI();aiSession=null;aiResume=null}
function aiPick(i){
 const s=aiSession
 if(!s||s.waiting||s.paused||s.report!==report||!s.bank[i])return
 pauseAI();s.i=i;go('practice')
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-act^="ai-"]');if(!el||el.disabled)return
 const [key,k,z]=el.dataset.act.slice(3).split(':')
 if(key==='options'){
  if(aiSession?.waiting)return toast('ยังรอคำตอบจาก AI อยู่')
  if(k==='oral'&&aiSession)pauseAI()
  aiOptions(k);return
 }
 if(key==='service')return void chooseService(k,z).catch(e=>modal('เริ่มประเมินไม่ได้','<p>'+esc(publicFail(e))+'</p>'))
 if(key==='stop')return stopDialog()
 const s=aiSession;if(!s||s.report!==report)return
 const row=s.rounds[s.i]
 if(key==='cancel'){pauseAI();row.error='หยุดรอผลแล้ว คำขอที่ส่งไปอาจยังใช้โควตา';aiPractice();return}
 if(s.waiting)return
 switch(key){
  case 'resume':s.paused=false;s.i=practice?.i??s.i;stopClock();go('practice');break
  case 'manual':pauseAI();s.paused=true;pickQ(s.i);break
  case 'switch':aiPick(+k);break
  case 'answer':submitToAI();break
  case 'timer':if(row.started)aiTimer(row,true);else row.started=Date.now();aiPractice();break
  case 'retry':{
    const reset=()=>{pauseAI();s.rounds[s.i]={turns:[],draft:'',elapsed:0,started:0};aiPractice()}
    if(row.turns.length||row.draft)ask('เริ่มข้อนี้ใหม่หรือไม่','คำตอบและคะแนนเดิมเฉพาะข้อนี้จะถูกล้าง',reset,'เริ่มใหม่');else reset();break
  }
  case 'next':if(s.i===19)aiRecap();else aiPick(s.i+1);break
  case 'summary':aiRecap();break
  case 'download':aiRecap(true);break
 }
})
window.addEventListener('hashchange',()=>{if(mode()!=='practice')pauseAI()})
render()
