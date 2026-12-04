import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,ranges,normalizeCodes,scanValue,computeAll,rangeCount,detectPrefix} from './tickets.js';
const school=(overrides={})=>({id:'a',name:'โรงเรียนทดสอบ',date:'2026-12-04',pte:'2',pst:'8',sent:'0120710 - 0120701',left:'',...overrides});
test('reverse ranges and unordered codes sort numerically and keep leading zeros',()=>{
 assert.equal(scanValue('0120710','0120701','range'),'0120701 - 0120710');
 assert.equal(normalizeCodes('0120710 - 0120708\n0120702, 0120705'),'0120702, 0120705, 0120708 - 0120710');
 assert.equal(scanValue('๐๑๒๐๗๐๑'),'0120701');
});
test('single, multiple, and range separators retain original parsing',()=>{
 assert.equal(scanValue('0120701\n0120703;0120708 ถึง 0120706'),'0120701, 0120703, 0120706 - 0120708');
 assert.equal(parse('0120701~0120703').set.size,3);
 assert.equal(ranges(parse('0120703, 0120701, 0120702').set),'0120701 - 0120703');
});
test('invalid scanner values are rejected without truncation',()=>{
 for(const value of ['123','01207010','ticket:0120701','0120701 9','0120701-0999999'])assert.throws(()=>scanValue(value));
 assert.throws(()=>scanValue('0120701','','range'));
 assert.equal(normalizeCodes('0120701, 9'),'0120701, 9');
});
test('duplicates remain visible after sorting',()=>{
 const value=normalizeCodes('0120703 - 0120701, 0120702');
 assert.deepEqual(parse(value).dups,[120702]);
 const r=computeAll([school({sent:value})])[0];
 assert.equal(r.bad,true);assert.equal(r.sentRaw,4);assert.equal(r.sent,3);assert.equal(r.arith,false);
});
test('attendance is sent minus returned codes, not numeric endpoints',()=>{
 const r=computeAll([school({left:'0120710 - 0120708, 0120702'})])[0];
 assert.equal(r.plan,10);assert.equal(r.sent,10);assert.equal(r.left.length,4);assert.equal(r.used.length,6);assert.equal(r.bad,false);
 assert.equal(ranges(r.used),'0120701, 0120703 - 0120707');
});
test('returned codes outside the sent set and repeated returns are flagged',()=>{
 const r=computeAll([school({left:'0120702,0120702,0999999'})])[0];
 assert.equal(r.left.length,1);assert.equal(r.bad,true);assert.equal(r.post.length,2);
});
test('returned tickets can be reused by any school; unreturned duplicates are flagged',()=>{
 const first=school({left:'0120708 - 0120710'});
 const second=school({id:'b',name:'โรงเรียนที่สอง',pte:'0',pst:'3',sent:'0120708 - 0120710'});
 let r=computeAll([first,second]);
 assert.equal(r[1].bad,false);assert.ok(r[1].pre.some(x=>x.t==='good'));assert.equal(r[0].pre.length,0);
 second.date='2026-11-01';r=computeAll([first,second]);
 assert.equal(r[1].bad,false);
 second.sent='0120701 - 0120703';assert.equal(computeAll([first,second])[1].bad,true);
});
test('oversized numeric input cannot lock up the parser',()=>{
 const p=parse('9'.repeat(400));assert.equal(p.set.size,0);assert.equal(p.tooBig,true);
});
test('reference example: descending scans produce 151 used codes, then 150 after a return',()=>{
 const sent=normalizeCodes(`${scanValue('0135150','0135001','range')}, ${scanValue('0134444')}`);
 assert.equal(sent,'0134444, 0135001 - 0135150');
 const s=school({pst:'151',pte:'0',sent,left:''});
 let r=computeAll([s])[0];
 assert.equal(r.used.length,151);
 assert.equal(ranges(r.used),'0134444, 0135001 - 0135150');
 assert.equal(r.diff,151);assert.equal(r.arith,true);
 s.left='0134444';r=computeAll([s])[0];
 assert.equal(r.used.length,150);assert.equal(ranges(r.used),'0135001 - 0135150');
 assert.equal(r.left.length,1);assert.equal(r.diff,150);
});
test('descending returned range splits used codes correctly; full returns give zero',()=>{
 const s=school({sent:'0135150 - 0135001, 0134444',left:'0135010 - 0135005',pst:'151',pte:'0'});
 const r=computeAll([s])[0];
 assert.equal(r.used.length,145);
 assert.equal(ranges(r.used),'0134444, 0135001 - 0135004, 0135011 - 0135150');
 assert.equal(r.used[0],134444);
 s.left=s.sent;assert.equal(computeAll([s])[0].used.length,0);
});
test('letter-prefixed codes like COMP0165240 are accepted and counted',()=>{
 assert.equal(scanValue('COMP0165240','COMP0165293','range'),'0165240 - 0165293');
 assert.equal(scanValue('comp0165240'),'0165240');
 assert.deepEqual(rangeCount('COMP0165240','COMP0165293'),{n:54});
 assert.deepEqual(rangeCount('COMP0165293','0165240'),{n:54});
 assert.equal(rangeCount('COMP0165240',''),null);
 assert.ok(rangeCount('COMP016524','COMP0165293').error);
 assert.equal(parse('COMP0165240-COMP0165293, COMP0165300').set.size,55);
 assert.equal(normalizeCodes('COMP0165293 - COMP0165240'),'0165240 - 0165293');
 assert.throws(()=>scanValue('ticket:0120701'));
});
test('no-return checkbox marks a school complete only while no returned codes exist',()=>{
 let r=computeAll([school()])[0];
 assert.equal(r.status.c,'neutral');assert.equal(r.noReturn,false);
 r=computeAll([school({noReturn:true})])[0];
 assert.equal(r.status.c,'ok');assert.equal(r.noReturn,true);assert.equal(r.used.length,10);
 r=computeAll([school({noReturn:true,left:'0120701'})])[0];
 assert.equal(r.noReturn,false);assert.equal(r.used.length,9);
});
test('ticket prefix is detected and printed on code ranges',()=>{
 assert.equal(detectPrefix('','comp0165240'),'COMP');
 assert.equal(detectPrefix('0165240'),'');
 assert.equal(ranges(parse('0165249 - 0165293, 0165300').set,'COMP'),'COMP0165249 - COMP0165293, COMP0165300');
 assert.equal(ranges(parse('0165300').set),'0165300');
});
test('check messages print codes with the ticket prefix',()=>{
 const a=school({id:'a',prefix:'COMP',left:'0120708 - 0120710'});
 const b=school({id:'b',pst:'3',pte:'0',sent:'0120708 - 0120710'});
 assert.match(computeAll([a,b])[1].pre[0].h,/COMP0120708 - COMP0120710/);
});
