import {parse, ranges, esc, computeAll, normalizeCodes, scanValue, rangeCount, detectPrefix} from './tickets.js';

const $=s=>document.querySelector(s);
const KEY='ticket-check-v2';
const fmt=n=>Number(n).toLocaleString('th-TH');
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const dateLabel=d=>d?new Date(`${d}T12:00:00`).toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'numeric'}):'ไม่ระบุวันที่';
const uid=()=>crypto.randomUUID();
const paths={search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',filter:'<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="9" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 10v7M14 10v7"/>',chevron:'<path d="m7 10 5 5 5-5"/>',school:'<path d="m3 9 9-6 9 6M5 8v13h14V8M9 21v-7h6v7M9 10h6"/>',scan:'<path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5M7 7v10M10 7v10M14 7v10M17 7v10"/>',edit:'<path d="m15 4 5 5M4 20l5-1L21 7l-5-5L4 14v6Z"/>',ticketCheck:'<path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z"/><path d="m9 12 2 2 4-4"/>'};
const icon=name=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||''}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
let state=[];
let storageFailed=false;
try{const old=JSON.parse(localStorage.getItem(KEY)||'[]');if(!Array.isArray(old))throw Error();state=old.map(s=>({...s,id:s.id||uid()}));}catch{storageFailed=true;}
let dateSort='desc';
let query='',dateFilter='',expanded=new Set(),scanModes=new Map(),results=[];
let toastTimer;
function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3400);}
function persist(){try{localStorage.setItem(KEY,JSON.stringify(state));return true;}catch{toast('บันทึกในเครื่องไม่ได้ กรุณาส่งออก CSV เพื่อเก็บข้อมูล');return false;}}
const visible=s=>(!query||String(s.name||'').toLocaleLowerCase().includes(query))&&(!dateFilter||s.date===dateFilter);
const issuesHTML=a=>a.length?`<ul class="issues">${a.map(x=>`<li class="${x.t}">${x.h}</li>`).join('')}</ul>`:'';
function scannerHTML(s,target){
 const key=`${s.id}:${target}`,mode=scanModes.get(key)||'range',isRange=mode==='range';
 const result=results[state.indexOf(s)];
 const tally=result?.[target==='sent'?'sentT':'leftT']||'';
 const isLeft=target==='left',off=isLeft&&!!result?.noReturn;
 const noReturnBox=isLeft?`<label class="no-return"><input type="checkbox" data-no-return ${off?'checked':''} ${(s.left||'').trim()?'disabled':''}> ไม่มีบัตรคืน</label>`:'';
 return `<section class="ticket-section${off?' is-off':''}" data-target="${target}">
  <div class="section-title"><h3>${target==='sent'?'บัตรที่ส่งให้':'บัตรที่เหลือคืน'}</h3><span data-count>${fmt(parse(s[target]).set.size)} ใบ</span>${noReturnBox}<div class="segmented" aria-label="วิธีสแกน"><button type="button" data-mode="single" aria-pressed="${!isRange}">ทีละใบ / หลายเลข</button><button type="button" data-mode="range" aria-pressed="${isRange}">ใบแรก–ใบท้าย</button></div></div>
  <div class="scan-body"><div class="scanner-fields"><div class="field"><label class="sr-only" for="scan-${s.id}-${target}">${isRange?'ใบแรก':'เลขบัตร'}</label><input id="scan-${s.id}-${target}" class="scan-input" data-scan="from" autocomplete="off" placeholder="${isRange?'ใบแรก':'สแกนหรือพิมพ์เลขบัตร'}"></div>
  ${isRange?`<div class="field"><label class="sr-only" for="end-${s.id}-${target}">ใบท้าย</label><input id="end-${s.id}-${target}" class="scan-input" data-scan="to" autocomplete="off" placeholder="ใบท้าย"></div>`:''}<button class="primary" data-action="scan-add">เพิ่ม</button></div>
  <label for="codes-${s.id}-${target}">เลขบัตรทั้งหมด</label><textarea class="code-editor" id="codes-${s.id}-${target}" data-codes="${target}" rows="2">${esc(s[target]||'')}</textarea>
  <div class="range-tally" data-range-tally aria-label="จำนวนบัตรแยกตามช่วง">${tally}</div>
  <div class="code-actions"><button data-action="sort" type="button">เรียงเลข</button></div><p class="error scan-error" role="alert"></p></div>
 </section>`;
}
// Ticket prefix for display: the school's own, else the one any other school was scanned with.
const prefixOf=s=>s.prefix||state.find(x=>x.prefix)?.prefix||'';
const scanToggleHTML=s=>`<button type="button" class="scan-toggle" data-action="toggle-scan" aria-expanded="${!scanCollapsed(s)}" aria-controls="detail-${esc(s.id)}-scan" aria-label="ตรวจบัตร" title="ตรวจบัตร">${icon('ticketCheck')}${results[state.indexOf(s)]?.bad?'<span class="issue-dot" aria-label="มีรายการต้องตรวจ"></span>':''}${icon('chevron')}</button>`;
function feedbackHTML(r,s){
 if(!r.sent)return `<section class="used-ticket-card"><h3>รหัสที่ใช้ไป</h3><p class="scan-note">สแกนหรือกรอกรหัสบัตรที่ส่งให้ด้านล่าง เพื่อแสดงรหัสที่ใช้ไปและจำนวนใบ</p><div class="used-ticket-foot">${scanToggleHTML(s)}</div></section>`;
 const usedCount=r.used.length;
 const planNote=r.plan===null?'':usedCount===r.plan?`ครบตามที่แจ้ง ${fmt(r.plan)} คน`:usedCount<r.plan?`แจ้งไว้ ${fmt(r.plan)} คน · ใช้บัตรน้อยกว่าที่แจ้ง ${fmt(r.plan-usedCount)} ใบ`:`แจ้งไว้ ${fmt(r.plan)} คน · ใช้บัตรมากกว่าที่แจ้ง ${fmt(usedCount-r.plan)} ใบ`;
 return `<section class="used-ticket-card" aria-label="รหัสบัตรที่ใช้ไป">
  <div class="used-ticket-heading"><h3>รหัสที่ใช้ไป${!r.filled?' (ใช้ทั้งหมด)':''}</h3><button type="button" class="primary" data-action="copy-used" ${usedCount?'':'disabled'}>คัดลอกรหัส</button></div>
  <pre class="codes used-ticket-codes">${ranges(r.used,prefixOf(s))||'ไม่มีรหัสที่ใช้ไป — คืนบัตรครบทุกใบ'}</pre>
  <div class="used-ticket-checks"><div><span>จำนวนตามรายการ (ส่ง − เหลือ)</span><strong>${fmt(r.sentRaw)} − ${fmt(r.leftRaw)} = ${fmt(r.diff)}</strong></div><div><span>รหัสที่ใช้ไป นับไม่ซ้ำ</span><strong>${fmt(usedCount)} ใบ <span class="badge ${r.arith?'ok':'bad'}">${r.arith?'ตรงกัน':'ไม่ตรงกัน'}</span></strong></div></div>
  <div class="used-ticket-foot"><div class="used-ticket-notes">${!r.filled&&!r.noReturn?'<p class="scan-note">ยังไม่กรอกบัตรเหลือคืน ถ้าโรงเรียนนี้ไม่มีบัตรคืน ให้ติ๊ก “ไม่มีบัตรคืน”</p>':''}
  ${!r.arith?'<p class="error">ผลลบจากรายการไม่ตรงกับรหัสที่ใช้ไป ตรวจเลขซ้ำและเลขคืนที่อยู่นอกชุดด้านล่าง จำนวนใช้ไปนับจากรหัสที่ไม่ซ้ำเท่านั้น</p>':''}
  ${planNote?`<p class="scan-note">${planNote}</p>`:''}</div>${scanToggleHTML(s)}</div>
 </section>
 ${r.left.length?`<details class="result-codes"><summary>รหัสบัตรเหลือคืน · ${fmt(r.left.length)} ใบ</summary><pre class="codes">${ranges(r.left,prefixOf(s))}</pre></details>`:''}`;
}
// Table status: only "บัตรเหลือ" (some tickets came back) or "มาครบ" (all sent tickets used).
const rowStatusHTML=r=>!r.sent?'—':r.left.length?`<span class="badge warn">บัตรเหลือ</span>`:'<span class="badge ok">มาครบ</span>';
// The scan area folds away once returns are keyed or "ไม่มีบัตรคืน" is ticked; the ตรวจบัตร button reopens it.
const scanOverride=new Map();
const scanDone=s=>!!(s.left||'').trim()||!!s.noReturn;
const scanCollapsed=s=>scanOverride.has(s.id)?scanOverride.get(s.id):scanDone(s)&&!results[state.indexOf(s)]?.bad; /* problems keep it open */
function setScanCollapsed(card,s,collapsed){scanOverride.set(s.id,collapsed);card.querySelector('.scan-panel').hidden=collapsed;card.querySelector('[data-action="toggle-scan"]').setAttribute('aria-expanded',String(!collapsed));}
const countLabel=value=>value===''||value==null?'—':fmt(value);
function cardHTML(s,i){
 const r=results[i],isOpen=expanded.has(s.id),detailId=`detail-${s.id}`;
 return `<tbody class="school-card" data-id="${esc(s.id)}">
  <tr class="school-heading">
   <th scope="row" class="school-name"><button class="row-toggle" data-action="toggle" aria-expanded="${isOpen}" aria-controls="${esc(detailId)}" aria-label="สแกนบัตร ${esc(s.name||'โรงเรียนไม่มีชื่อ')}">${icon('chevron')}<span>${esc(s.name||'โรงเรียนไม่มีชื่อ')}</span></button></th>
   <td class="date-cell">${s.date?esc(dateLabel(s.date)):'—'}</td>
   <td class="time-cell">${esc(s.time||'—')}</td>
   <td class="number-cell">${countLabel(s.pte)}</td>
   <td class="number-cell">${countLabel(s.pst)}</td>
   <td class="number-cell" data-summary-total>${countLabel(r.plan)}</td>
   <td class="number-cell" data-summary-came>${r.sent?fmt(r.used.length):'—'}</td>
   <td class="status-cell">${rowStatusHTML(r)}</td>
  </tr>
  <tr class="detail-row" id="${esc(detailId)}" ${isOpen?'':'hidden'}><td colspan="8"><div class="school-detail">
   <div class="feedback">${feedbackHTML(r,s)}</div>
   <div class="scan-panel" id="${esc(detailId)}-scan" ${scanCollapsed(s)?'hidden':''}>
    <div class="scan-issues">${issuesHTML([...r.pre,...r.post])}</div>
    <div class="ticket-columns">${scannerHTML(s,'sent')}${scannerHTML(s,'left')}</div>
    <div class="detail-actions"><button type="button" data-action="edit">${icon('edit')}<span>แก้ไขโรงเรียน</span></button><button type="button" class="delete-school" data-action="delete-school" aria-label="ลบโรงเรียนนี้" title="ลบโรงเรียนนี้">${icon('trash')}</button></div>
   </div>
  </div></td></tr>
 </tbody>`;
}
function sortedSchools(){return state.map((s,i)=>({s,i})).filter(({s})=>visible(s)).sort((a,b)=>{
 if(!a.s.date&&!b.s.date)return a.i-b.i;
 if(!a.s.date)return 1;if(!b.s.date)return -1;
 return (dateSort==='desc'?b.s.date.localeCompare(a.s.date):a.s.date.localeCompare(b.s.date))||a.i-b.i;
});}
function renderOverview(){const shown=state.map((s,i)=>({s,r:results[i]})).filter(x=>visible(x.s));
 const stats=[['โรงเรียน',shown.length],['คนเข้าชม (แจ้ง)',shown.reduce((n,x)=>n+(x.r.plan||0),0)],['ใช้บัตรทั้งหมด (ใบ)',shown.reduce((n,x)=>n+x.r.used.length,0)],['บัตรเหลือ',shown.reduce((n,x)=>n+x.r.left.length,0)],['ต้องตรวจสอบ',shown.filter(x=>x.r.bad).length]];
 $('#overview').hidden=!state.length;$('#overview').innerHTML=stats.map(([label,value],i)=>`<div class="stat ${i===4&&value?'problem':''}"><span>${label}</span><strong>${fmt(value)}</strong></div>`).join('');
 $('#data-tools').hidden=!state.length;$('#record-count').textContent=`${fmt(shown.length)} โรงเรียน · บันทึกในเบราว์เซอร์นี้`;
 $('#no-results').hidden=!state.length||!!shown.length;
}
function render(){
 results=computeAll(state);
 const rows=sortedSchools();
 $('#schools').innerHTML=`<table class="register-table"><caption class="sr-only">รายชื่อโรงเรียนและจำนวนผู้เข้าชม</caption><colgroup><col class="col-name"><col class="col-date"><col class="col-time"><col class="col-count"><col class="col-count"><col class="col-count"><col class="col-count"><col class="col-status"></colgroup><thead><tr><th scope="col" class="name-heading">โรงเรียน</th><th scope="col" aria-sort="${dateSort==='desc'?'descending':'ascending'}"><button type="button" id="sort-date" class="sort-date">วันที่ <strong>${dateSort==='desc'?'ล่าสุด':'เก่าสุด'}</strong>${icon('chevron')}</button></th><th scope="col">เวลา</th><th scope="col" class="number-cell">ครู</th><th scope="col" class="number-cell">นักเรียน</th><th scope="col" class="number-cell">รวม</th><th scope="col" class="number-cell">ใช้ไป (ใบ)</th><th scope="col" class="status-heading">สถานะ</th></tr></thead>${rows.map(({s,i})=>cardHTML(s,i)).join('')}${rows.length?'':`<tbody><tr><td colspan="7" class="table-empty">${state.length?'ไม่พบโรงเรียนที่ตรงกับการค้นหา':'ยังไม่มีโรงเรียน กด “+ โรงเรียน” เพื่อเริ่มเพิ่มข้อมูล'}</td></tr></tbody>`}</table>`;
 renderOverview();$('#no-results').hidden=true;
}
function refreshResults(){results=computeAll(state);document.querySelectorAll('.school-card').forEach(card=>{const i=state.findIndex(s=>s.id===card.dataset.id);const r=results[i];card.querySelector('[data-summary-total]').textContent=countLabel(r.plan);card.querySelector('[data-summary-came]').textContent=r.sent?fmt(r.used.length):'—';card.querySelector('.status-cell').innerHTML=rowStatusHTML(r);card.querySelector('.feedback').innerHTML=feedbackHTML(r,state[i]);card.querySelector('.scan-issues').innerHTML=issuesHTML([...r.pre,...r.post]);card.querySelectorAll('[data-target]').forEach(box=>{
 const target=box.dataset.target;
 box.querySelector('[data-count]').textContent=`${fmt(parse(state[i][target]).set.size)} ใบ`;
 box.querySelector('[data-range-tally]').innerHTML=r[target==='sent'?'sentT':'leftT'];const nr=box.querySelector('[data-no-return]');if(nr)nr.disabled=!!(state[i].left||'').trim();
});});renderOverview();}
$('#search-form').addEventListener('submit',e=>{e.preventDefault();query=$('#search').value.trim().toLocaleLowerCase();render();});
$('#search').addEventListener('input',()=>{query=$('#search').value.trim().toLocaleLowerCase();render();});
$('#toggle-filter').addEventListener('click',()=>{const panel=$('#filter-panel');panel.hidden=!panel.hidden;$('#toggle-filter').setAttribute('aria-expanded',String(!panel.hidden));});
$('#date-filter').addEventListener('change',e=>{dateFilter=e.target.value;render();});
$('#clear-date').addEventListener('click',()=>{$('#date-filter').value='';dateFilter='';render();});
$('#reset-search').addEventListener('click',()=>{$('#search').value='';$('#date-filter').value='';query='';dateFilter='';render();$('#search').focus();});

// Drafts stay separate until Save, including edits to existing schools.
let drafts=[],editingId=null,dirty=false,closeArmed=false;
const dialog=$('#school-dialog');
const newDraft=()=>({id:uid(),name:'',date:dateFilter||today(),time:'',pte:'',pst:'',sent:'',left:'',first:'',last:''});
function rangeCountHTML(s){const r=rangeCount(s.first,s.last);if(!r)return '';if(r.error)return `<span class="bad">${esc(r.error)}</span>`;return `จำนวน <b>${r.n.toLocaleString('th-TH')}</b> ใบ`;}
function draftHTML(s,index){return `<section class="draft-card" data-draft="${s.id}"><div class="draft-heading"><h2>${editingId?'แก้ไขโรงเรียน':'เพิ่มโรงเรียน'}</h2><button type="button" class="icon-button delete-button" data-draft-action="delete" aria-label="ลบโรงเรียนรายการที่ ${index+1}">${icon('trash')}</button><button type="button" class="icon-button" data-draft-action="collapse" aria-label="ย่อแบบฟอร์ม" aria-expanded="true">${icon('chevron')}</button></div><div class="field-grid">
 <div class="field full"><label for="name-${s.id}">ชื่อโรงเรียน</label><input id="name-${s.id}" data-field="name" value="${esc(s.name)}" placeholder="ชื่อโรงเรียน" required></div>
 <div class="field"><label for="date-${s.id}">วันที่</label><input id="date-${s.id}" data-field="date" type="date" value="${esc(s.date||'')}"></div><div class="field"><label for="time-${s.id}">เวลา</label><input id="time-${s.id}" data-field="time" type="time" value="${esc(s.time||'')}"></div>
 <div class="people-grid"><div class="field"><label for="pte-${s.id}">ครู</label><input id="pte-${s.id}" data-field="pte" type="number" min="0" step="1" value="${esc(s.pte??'')}" placeholder="0"></div><div class="field"><label for="pst-${s.id}">นักเรียน</label><input id="pst-${s.id}" data-field="pst" type="number" min="0" step="1" value="${esc(s.pst??'')}" placeholder="0"></div><div class="field"><label for="total-${s.id}">รวม</label><input id="total-${s.id}" data-total readonly value="${(+s.pte||0)+(+s.pst||0)}" tabindex="-1"></div></div>
 <div class="field"><label for="first-${s.id}">ใบแรก</label><input id="first-${s.id}" data-field="first" autocomplete="off" value="${esc(s.first||'')}" placeholder="ใบแรก"></div><div class="field"><label for="last-${s.id}">ใบท้าย</label><input id="last-${s.id}" data-field="last" autocomplete="off" value="${esc(s.last||'')}" placeholder="ใบท้าย"></div>
 <p class="range-count" data-range-count aria-live="polite">${rangeCountHTML(s)}</p>
 <details class="draft-scan-extra" ${s.sent?'open':''}><summary>หลายช่วง / วางเลขบัตร</summary><textarea data-field="sent" aria-label="เลขบัตรหลายช่วง">${esc(s.sent||'')}</textarea></details>
 </div></section>`;}
function renderDrafts(){ $('#drafts').innerHTML=drafts.map(draftHTML).join('');$('#add-another').hidden=!!editingId; }
function openDialog(id=null){editingId=id;drafts=id?[{...state.find(s=>s.id===id),first:'',last:''}]:[newDraft()];dirty=false;closeArmed=false;$('#form-error').textContent='';renderDrafts();dialog.showModal();requestAnimationFrame(()=>$('#drafts input').focus());}
function closeDialog(){if(dirty&&!closeArmed){closeArmed=true;$('#form-error').textContent='มีข้อมูลที่ยังไม่ได้บันทึก กดปิดอีกครั้งเพื่อยกเลิก';return;}dialog.close();}
$('#add-school').addEventListener('click',()=>openDialog());$('#close-dialog').addEventListener('click',closeDialog);
dialog.addEventListener('cancel',e=>{e.preventDefault();closeDialog();});
$('#add-another').addEventListener('click',()=>{drafts.push(newDraft());dirty=true;renderDrafts();$('#drafts').lastElementChild.querySelector('input').focus();});
$('#drafts').addEventListener('input',e=>{const field=e.target.dataset.field;if(!field)return;const card=e.target.closest('[data-draft]'),s=drafts.find(s=>s.id===card.dataset.draft);s[field]=e.target.value;dirty=true;closeArmed=false;$('#form-error').textContent='';if(field==='pte'||field==='pst')card.querySelector('[data-total]').value=(+s.pte||0)+(+s.pst||0);if(field==='first'||field==='last')card.querySelector('[data-range-count]').innerHTML=rangeCountHTML(s);});
$('#drafts').addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!=='Tab')return;const field=e.target.dataset.field;if(!['first','last'].includes(field))return;if(e.key==='Tab')return;e.preventDefault();const card=e.target.closest('[data-draft]');if(field==='first')card.querySelector('[data-field="last"]').focus();else $('#school-form button[type="submit"]').focus();});
const deleteArmed=new Set();
$('#drafts').addEventListener('click',e=>{const button=e.target.closest('[data-draft-action]');if(!button)return;const card=button.closest('[data-draft]'),id=card.dataset.draft;if(button.dataset.draftAction==='collapse'){const grid=card.querySelector('.field-grid');grid.hidden=!grid.hidden;button.setAttribute('aria-expanded',String(!grid.hidden));return;}if(!deleteArmed.has(id)){deleteArmed.add(id);button.setAttribute('aria-label','กดอีกครั้งเพื่อยืนยันลบ');$('#form-error').textContent='กดปุ่มถังขยะอีกครั้งเพื่อยืนยันลบโรงเรียนนี้';return;}deleteArmed.delete(id);if(editingId){state=state.filter(s=>s.id!==id);persist();dialog.close();render();toast('ลบโรงเรียนแล้ว');}else{drafts=drafts.filter(s=>s.id!==id);if(!drafts.length)drafts=[newDraft()];dirty=true;renderDrafts();$('#form-error').textContent='';}});
$('#school-form').addEventListener('submit',e=>{e.preventDefault();$('#form-error').textContent='';try{
 const saved=drafts.map(s=>{if(!s.name.trim())throw Error('กรุณากรอกชื่อโรงเรียน');for(const k of ['pte','pst'])if(s[k]!==''&&(!Number.isSafeInteger(+s[k])||+s[k]<0))throw Error('จำนวนครูและนักเรียนต้องเป็นจำนวนเต็มตั้งแต่ 0');
 let sent=s.sent||'';if(s.first||s.last){const addition=s.first&&s.last?scanValue(s.first,s.last,'range'):scanValue(s.first||s.last);sent=[sent,addition].filter(Boolean).join(', ');}
 const {first,last,...record}=s;const pf=detectPrefix(s.first,s.last,s.sent);if(pf)record.prefix=pf;return {...record,name:s.name.trim(),sent:normalizeCodes(sent)};});
 if(editingId)state=state.map(s=>s.id===editingId?saved[0]:s);else state.push(...saved);
 const stored=persist();dialog.close();render();if(stored)toast(`บันทึก ${saved.length} โรงเรียนแล้ว`);
 }catch(error){$('#form-error').textContent=error.message;}});

function commitScan(box){const card=box.closest('[data-id]'),s=state.find(s=>s.id===card.dataset.id),target=box.dataset.target,mode=scanModes.get(`${s.id}:${target}`)||'range';const from=box.querySelector('[data-scan="from"]'),to=box.querySelector('[data-scan="to"]');try{const value=scanValue(from.value,to?.value,mode);const pf=detectPrefix(from.value,to?.value);if(pf)s.prefix=pf;s[target]=normalizeCodes([s[target],value].filter(Boolean).join(', '));box.querySelector('[data-codes]').value=s[target];from.value='';if(to)to.value='';box.querySelector('.scan-error').textContent='';persist();refreshResults();if(target==='left'){setScanCollapsed(card,s,true);card.querySelector('[data-action="toggle-scan"]').focus();}else from.focus();toast('เพิ่มเลขบัตรและเรียงลำดับแล้ว');}catch(error){box.querySelector('.scan-error').textContent=error.message;}}
$('#schools').addEventListener('click',e=>{const button=e.target.closest('button');if(!button)return;if(button.id==='sort-date'){dateSort=dateSort==='desc'?'asc':'desc';render();$('#sort-date').focus();return;}const card=button.closest('[data-id]');if(!card)return;const s=state.find(s=>s.id===card.dataset.id),box=button.closest('[data-target]');if(button.dataset.mode){scanModes.set(`${s.id}:${box.dataset.target}`,button.dataset.mode);box.outerHTML=scannerHTML(s,box.dataset.target);return;}
 switch(button.dataset.action){case 'toggle':{const detail=card.querySelector('.detail-row');detail.hidden=!detail.hidden;button.setAttribute('aria-expanded',String(!detail.hidden));detail.hidden?expanded.delete(s.id):expanded.add(s.id);break;}case 'edit':openDialog(s.id);break;case 'delete-school':{
  if(!button.dataset.armed){button.dataset.armed='1';button.classList.add('armed');button.innerHTML=`${icon('trash')}<span>กดอีกครั้งเพื่อลบ</span>`;setTimeout(()=>{if(button.isConnected){delete button.dataset.armed;button.classList.remove('armed');button.innerHTML=icon('trash');}},4000);break;}
  state=state.filter(x=>x.id!==s.id);expanded.delete(s.id);scanOverride.delete(s.id);persist();render();toast(`ลบ “${s.name||'โรงเรียนไม่มีชื่อ'}” แล้ว`);break;}case 'toggle-scan':setScanCollapsed(card,s,!scanCollapsed(s));break;case 'scan-add':commitScan(box);break;case 'sort':{const editor=box.querySelector('[data-codes]');s[box.dataset.target]=normalizeCodes(editor.value);editor.value=s[box.dataset.target];persist();refreshResults();toast('เรียงเลขแล้ว');break;}case 'copy-used':copyText(ranges(results[state.indexOf(s)].used,prefixOf(s)));break;}});
$('#schools').addEventListener('change',e=>{if(!e.target.matches('[data-no-return]'))return;const box=e.target.closest('[data-target]'),s=state.find(s=>s.id===e.target.closest('[data-id]').dataset.id);s.noReturn=e.target.checked;box.classList.toggle('is-off',e.target.checked);persist();refreshResults();if(e.target.checked){const card=box.closest('[data-id]');setScanCollapsed(card,s,true);card.querySelector('[data-action="toggle-scan"]').focus();}});
// Either endpoint may arrive first, including scans into the right-hand field.
function advanceScan(input){
 const box=input.closest('[data-target]');
 const from=box.querySelector('[data-scan="from"]'),to=box.querySelector('[data-scan="to"]');
 if(to){
  if(!from.value.trim()){from.focus();return;}
  if(!to.value.trim()){to.focus();return;}
 }
 commitScan(box);
}
$('#schools').addEventListener('keydown',e=>{
 if(!e.target.matches('.scan-input')||!['Enter','Tab'].includes(e.key)||!e.target.value.trim())return;
 e.preventDefault();advanceScan(e.target);
});
$('#schools').addEventListener('paste',e=>{if(!e.target.matches('.scan-input'))return;const value=e.clipboardData.getData('text');if(!/[\n,;|–—~-]|ถึง/.test(value))return;const box=e.target.closest('[data-target]');if(box.querySelector('[data-scan="to"]'))return;e.preventDefault();e.target.value=value;commitScan(box);});
$('#schools').addEventListener('input',e=>{if(!e.target.matches('[data-codes]'))return;const s=state.find(s=>s.id===e.target.closest('[data-id]').dataset.id);s[e.target.dataset.codes]=e.target.value;persist();refreshResults();});
$('#schools').addEventListener('focusout',e=>{if(!e.target.matches('[data-codes]'))return;const s=state.find(s=>s.id===e.target.closest('[data-id]').dataset.id);const pf=detectPrefix(e.target.value);if(pf)s.prefix=pf;s[e.target.dataset.codes]=normalizeCodes(e.target.value);e.target.value=s[e.target.dataset.codes];persist();refreshResults();});
async function copyText(value){try{await navigator.clipboard.writeText(value);toast('คัดลอกแล้ว');}catch{$('#copy-fallback').hidden=false;$('#copy-fallback').textContent=value;$('#copy-fallback').focus();toast('คัดลอกไม่ได้ เลือกข้อความด้านล่างเพื่อคัดลอก');}}
const headers=['ชื่อโรงเรียน','วันที่','เวลา','ครู','นักเรียน','รวม','บัตรที่ใช้ไป (ใบ)','บัตรเหลือ','รหัสส่ง','รหัสที่เหลือ','รหัสที่ใช้ไป'];
function exportRows(){return state.flatMap((s,i)=>{if(!visible(s))return [];const r=results[i];return [[s.name,s.date||'',s.time||'',s.pte||0,s.pst||0,r.plan||0,r.used.length,r.left.length,ranges(parse(s.sent).set,prefixOf(s)),ranges(r.left,prefixOf(s)),ranges(r.used,prefixOf(s))]];});}
const safeCell=value=>{const text=String(value);return /^[=+\-@\t\r]/.test(text)?"'"+text:text;};
$('#copy-table').addEventListener('click',()=>copyText([headers,...exportRows()].map(row=>row.map(v=>safeCell(v).replace(/[\t\r\n]+/g,' ')).join('\t')).join('\n')));
$('#export-csv').addEventListener('click',()=>{const csv='\uFEFF'+[headers,...exportRows()].map(row=>row.map(v=>'"'+safeCell(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`ตรวจบัตร-${today()}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
render();if(storageFailed)toast('อ่านข้อมูลเดิมไม่ได้ กรุณาตรวจสอบพื้นที่จัดเก็บของเบราว์เซอร์');
// Scanners without an Enter/Tab suffix also work after a complete 7-digit scan.
const scanTimers=new WeakMap();
$('#schools').addEventListener('input',e=>{
 const input=e.target;if(!input.matches('.scan-input'))return;
 clearTimeout(scanTimers.get(input));
 if(!/^[A-Za-z]*[0-9๐-๙]{7}$/.test(input.value))return;
 scanTimers.set(input,setTimeout(()=>{
  if(!input.isConnected||document.activeElement!==input||!/^[A-Za-z]*[0-9๐-๙]{7}$/.test(input.value))return;
  const box=input.closest('[data-target]');
  box.dataset.lastAuto=String(Date.now());
  advanceScan(input);
 },180));
});
$('#schools').addEventListener('keydown',e=>{
 if(!e.target.matches('.scan-input')||!['Enter','Tab'].includes(e.key))return;
 clearTimeout(scanTimers.get(e.target));
 const box=e.target.closest('[data-target]');
 if(!e.target.value&&Date.now()-Number(box.dataset.lastAuto||0)<400)e.preventDefault();
},true);
// Expand a collapsed draft before native validation focuses an invalid field.
$('#school-form').addEventListener('invalid',e=>{
 const grid=e.target.closest('.field-grid');
 if(grid){grid.hidden=false;grid.closest('.draft-card').querySelector('[data-draft-action="collapse"]').setAttribute('aria-expanded','true');}
},true);
dialog.addEventListener('close',()=>deleteArmed.clear());
