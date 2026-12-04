const fmt=n=>n.toLocaleString("th-TH");
const thDate=iso=>new Date(iso+"T12:00:00").toLocaleDateString("th-TH");
// Ticket codes may carry a letter prefix (e.g. COMP0165240); only the digits identify the ticket.
const clean=v=>String(v??'').replace(/[๐-๙]/g,c=>String(c.charCodeAt(0)-3664)).replace(/[A-Za-z]+(?=\d)/g,'');
const RE=/(\d{3,})(?:\s*(?:-|–|—|~|ถึง)\s*(\d{3,}))?/g;
function parse(str){
  const count=new Map();let tooBig=false;const odd=[];
  for(const m of clean(str).matchAll(RE)){
    for(const t of [m[1],m[2]])if(t&&t.length!==7&&!odd.includes(t))odd.push(t);
    let lo=+m[1],hi=m[2]?+m[2]:lo;if(lo>hi)[lo,hi]=[hi,lo];
    if(!Number.isSafeInteger(lo)||!Number.isSafeInteger(hi)||hi-lo>50000){tooBig=true;continue}
    for(let x=lo;x<=hi;x++)count.set(x,(count.get(x)||0)+1);
  }
  const dups=[];for(const [k,v] of count)if(v>1)dups.push(k);
  return{set:new Set(count.keys()),dups:dups.sort((a,b)=>a-b),tooBig,odd};
}
const pad=n=>String(n).padStart(7,'0');
// Letter prefix printed on the tickets (e.g. COMP), taken from the first prefixed code in the values.
function detectPrefix(...values){for(const v of values){const m=String(v??'').match(/([A-Za-z]+)(?=[0-9๐-๙])/);if(m)return m[1].toUpperCase()}return ''}
function ranges(nums,prefix=''){
  const pad=n=>prefix+String(n).padStart(7,'0');
  const a=[...nums].sort((x,y)=>x-y);const out=[];
  for(const x of a){const r=out[out.length-1];if(r&&x===r[1]+1)r[1]=x;else out.push([x,x])}
  return out.map(([s,e])=>s===e?pad(s):pad(s)+' - '+pad(e)).join(', ');
}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function rawCount(str){let n=0;for(const m of clean(str).matchAll(RE)){let lo=+m[1],hi=m[2]?+m[2]:lo;if(lo>hi)[lo,hi]=[hi,lo];if(hi-lo<=50000)n+=hi-lo+1}return n}
function tally(str,uniq){
  const parts=[];let raw=0;
  for(const m of clean(str).matchAll(RE)){
    let lo=+m[1],hi=m[2]?+m[2]:lo;if(lo>hi)[lo,hi]=[hi,lo];
    const n=hi-lo+1;raw+=n;
    parts.push(`<span>${m[2]?esc(m[1])+'–'+esc(m[2]):esc(m[1])} = <b>${fmt(n)}</b></span>`);
  }
  if(!parts.length)return '';
  const dup=raw-uniq;
  return parts.join('')+`<span class="total">รวม <b>${fmt(uniq)}</b> ใบ${dup>0?` (นับซ้ำ ${fmt(dup)})`:''}</span>`;
}
const num=v=>v===''||v==null||isNaN(+v)?null:+v;

export function computeAll(state){

  const parsed=state.map(s=>({S:parse(s.sent),L:parse(s.left)}));
  const leftSets=parsed.map(x=>new Set([...x.L.set].filter(c=>x.S.set.has(c))));

  const owner=new Map();
  state.forEach((s,i)=>{for(const c of parsed[i].S.set){if(!owner.has(c))owner.set(c,[]);owner.get(c).push(i)}});
  return state.map((s,i)=>{
    const {S,L}=parsed[i];const pf=s.prefix||state.find(x=>x.prefix)?.prefix||'';
    const left=[...L.set].filter(c=>S.set.has(c)), outside=[...L.set].filter(c=>!S.set.has(c));
    const ls=new Set(left);
    const used=[...S.set].filter(c=>!ls.has(c)).sort((a,b)=>a-b);
    left.sort((a,b)=>a-b);
    const pst=num(s.pst),pte=num(s.pte);
    const plan=(pst!==null||pte!==null)?(pst||0)+(pte||0):num(s.n);
    const pre=[],post=[];
    if(S.tooBig||L.tooBig)pre.push({t:'bad',h:'มีช่วงยาวเกิน 50,000 ใบ ระบบข้ามช่วงนั้นไป ตรวจว่าพิมพ์เลขถูกหรือไม่'});
    const oddMsg=(lbl,o)=>({t:'warn',h:`${lbl}มีเลขที่ไม่ใช่ 7 หลัก: <code>${o.map(esc).join(', ')}</code> ตรวจว่าพิมพ์เลขเกินหรือขาดหรือไม่`});
    if(S.odd.length)pre.push(oddMsg('รหัสที่ส่งให้',S.odd));
    if(L.odd.length)post.push(oddMsg('รหัสที่เหลือ',L.odd));
    if(S.dups.length)pre.push({t:'bad',h:`รหัสที่ส่งให้ทับกันเอง ${fmt(S.dups.length)} ใบ: <code>${ranges(S.dups,pf)}</code>`});
    const cross=new Map(),reuse=new Map();
    for(const c of S.set){const o=owner.get(c);if(o.length>1)for(const j of o)if(j!==i){
      /* บัตรที่โรงเรียนใดคีย์ว่าเหลือคืน ถือว่าเอาไปใช้ต่อได้ ไม่สนวันหรือเวลา */
      if(leftSets[i].has(c))continue; /* โรงเรียนนี้คืนบัตรใบนี้ ไม่ต้องเตือน */
      const m=leftSets[j].has(c)?reuse:cross;if(!m.has(j))m.set(j,[]);m.get(j).push(c)}}
    for(const [j,cs] of cross)pre.push({t:'bad',h:`รหัสที่ส่งให้ซ้ำกับ “${esc(state[j].name||'โรงเรียนไม่มีชื่อ')}” (ไม่มีโรงเรียนไหนคีย์ว่าเหลือคืน) ${fmt(cs.length)} ใบ: <code>${ranges(cs,pf)}</code>`});
    for(const [j,cs] of reuse)pre.push({t:'good',h:`ใช้ซ้ำบัตรเหลือจาก “${esc(state[j].name||'โรงเรียนไม่มีชื่อ')}” ${state[j].date?'('+thDate(state[j].date)+')':''} ${fmt(cs.length)} ใบ: <code>${ranges(cs,pf)}</code>`});
    if(L.dups.length)post.push({t:'bad',h:`รหัสที่เหลือที่กรอกทับกันเอง ${fmt(L.dups.length)} ใบ: <code>${ranges(L.dups,pf)}</code> มักเกิดจากเขียนปลายช่วงสลับกัน`});
    if(outside.length)post.push({t:'bad',h:`รหัสที่เหลือ ${fmt(outside.length)} ใบไม่ได้อยู่ในรหัสที่ส่งให้: <code>${ranges(outside,pf)}</code>`});
    let sentCheck=null;
    if(S.set.size&&plan!==null)sentCheck=plan===S.set.size?{c:'ok',t:`รหัส ${fmt(S.set.size)} ใบ ตรงกับจำนวนคน ${fmt(plan)} คน`}:{c:'bad',t:`รหัส ${fmt(S.set.size)} ใบ แต่จำนวนคน ${fmt(plan)} คน ${S.set.size>plan?'เกิน':'ขาด'} ${fmt(Math.abs(S.set.size-plan))} ใบ`};
    else if(S.set.size)sentCheck={c:'',t:`รหัส ${fmt(S.set.size)} ใบ · ใส่จำนวนคนเข้าชมเพื่อเทียบ`};
    const filled=!!(s.left||'').trim(), has=S.set.size>0, noReturn=!filled&&!!s.noReturn;
    const came=null,st=null,te=null,match=null;
    const sentRaw=rawCount(s.sent),leftRaw=rawCount(s.left),diff=sentRaw-leftRaw;
    const arith=has?diff===used.length:null;
    const bad=pre.some(x=>x.t==='bad')||(filled&&post.some(x=>x.t==='bad'))||(sentCheck&&sentCheck.c==='bad')||match===false||arith===false;
    let status;
    if(!S.set.size)status={c:'idle',t:'ยังไม่กรอก'};
    else if(bad)status={c:'bad',t:'ต้องตรวจ'};
    else if(noReturn)status={c:'ok',t:'ไม่มีบัตรคืน'};
    else if(!filled)status={c:'neutral',t:'ยังไม่กรอกบัตรคืน'};
    else if(match)status={c:'ok',t:'ตรงกับคนที่มา'};
    else status={c:'ok',t:'ตรงกัน'};
    return{sentT:tally(s.sent,S.set.size),leftT:tally(s.left,L.set.size),sent:S.set.size,plan,pst,pte,st,te,came,match,sentRaw,leftRaw,diff,arith,used,left,pre,post,sentCheck,status,bad,filled,noReturn};
  });
}


export {parse, ranges, rawCount, esc, clean, detectPrefix};
// Live count for the first/last fields: null while incomplete, otherwise {n} or {error}.
export function rangeCount(a,b){
  a=clean(a).trim();b=clean(b).trim();
  if(!a||!b)return null;
  if(!/^\d{7}$/.test(a)||!/^\d{7}$/.test(b))return{error:'เลขบัตรต้องมี 7 หลัก'};
  const n=Math.abs(+a-+b)+1;
  return n>50000?{error:'ช่วงบัตรต้องไม่เกิน 50,000 ใบ'}:{n};
}
export function normalizeCodes(value) {
  const text=clean(value);
  // Do not silently delete malformed input or turn it into a valid ticket.
  if(text.replace(RE,'').replace(/[\s,;|]+/g,''))return text;
  const entries=[];
  for(const m of text.matchAll(RE)) {
    const a=m[1], b=m[2];
    const pair=b && +a>+b ? [b,a] : [a,b];
    entries.push({n:+pair[0],text:pair[1]&&+pair[0]!==+pair[1]?`${pair[0]} - ${pair[1]}`:pair[0]});
  }
  // Keep duplicate entries: the original validation must still report overlaps.
  return entries.sort((a,b)=>a.n-b.n).map(x=>x.text).join(', ');
}
export function scanValue(a,b='',mode='single') {
  const normalize=v=>clean(v).trim();
  a=normalize(a); b=normalize(b);
  if(mode==='range') {
    if(!/^\d{7}$/.test(a)||!/^\d{7}$/.test(b))throw new Error('กรุณาสแกนใบแรกและใบท้ายให้ครบ 7 หลัก');
    if(Math.abs(+a-+b)>50000)throw new Error('ช่วงบัตรต้องไม่เกิน 50,000 ใบ');
    return normalizeCodes(`${a} - ${b}`);
  }
  if(!a)throw new Error('กรุณาสแกนหรือกรอกเลขบัตร');
  const residue=a.replace(RE,'').replace(/[\s,;|]+/g,'');
  const p=parse(a);
  if(residue||p.odd.length||!p.set.size||p.tooBig)throw new Error('ใช้เลขบัตร 7 หลัก คั่นด้วยจุลภาค ขึ้นบรรทัดใหม่ หรือขีดสำหรับช่วง');
  return normalizeCodes(a);
}
