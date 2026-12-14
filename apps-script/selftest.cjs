// Code.gs 순수 함수 셀프테스트 : node apps-script/selftest.cjs (Apps Script 전역은 스텁)
const fs = require('fs'), vm = require('vm'), assert = require('assert')
const ctx = { console, Utilities: { formatDate: (d, tz, f) => {
  const k = new Date(d.getTime() + 9 * 3600e3), p = (n) => String(n).padStart(2, '0')
  const m = { yyyy: k.getUTCFullYear(), MM: p(k.getUTCMonth() + 1), dd: p(k.getUTCDate()), HH: p(k.getUTCHours()), mm: p(k.getUTCMinutes()), ss: p(k.getUTCSeconds()) }
  return f.replace(/'T'/, 'T').replace(/yyyy|MM|dd|HH|mm|ss/g, (t) => m[t]) } } }
vm.runInNewContext(fs.readFileSync(process.argv[2] || require("path").join(__dirname, "Code.gs"), 'utf8') + '\nthis.T={validate_,buildNote_,noteFileName_,safeName_,uniqueNames_,asciiJson_,newReqId_}', ctx)
const T = ctx.T
assert.strictEqual(T.safeName_('a/b:c?.png'), 'a_b_c_.png')
assert.strictEqual(T.safeName_('../x'), '_x')
assert.deepStrictEqual(T.uniqueNames_(['a.png', 'A.png', 'a.png']), ['a.png', 'A (2).png', 'a (3).png'])
assert.strictEqual(T.asciiJson_({ p: '/한' }), '{"p":"/\\ud55c"}')
assert.match(T.newReqId_(), /^\d{8}-\d{6}-[a-z0-9]{4}$/)
assert.throws(() => T.validate_({ name: '', department: 'x', requestType: 'y', dueDate: '2026-12-20' }), /이름/)
assert.throws(() => T.validate_({ name: 'a', department: 'x', requestType: 'y', dueDate: '2026/12/20' }), /형식/)
assert.throws(() => T.validate_({ name: 'a', department: 'x', requestType: 'y', dueDate: '2026-12-20', files: ['f'] }), /reqId/)
const p = T.validate_({ name: '홍"길동', department: '마케팅', requestType: '사이트 수정', dueDate: '2026-12-20', reqId: '20261214-153000-ab12',
  detail: { '1. 사이트명': '보증서 사이트', '3. 상세내용 입력': '줄1\n줄2' }, files: ['shot.png', 'doc.zip'] })
const now = new Date('2026-12-14T06:30:00Z')
const md = T.buildNote_(p, now)
console.log(md); console.log(T.noteFileName_(p, now))
assert.ok(md.includes('시작: 2026-12-14T15:30:00'))
assert.ok(md.includes('  - "홍\\"길동"'))
assert.ok(md.includes('![[03 - Work/06 - Work Reqeust/Attach/20261214-153000-ab12/shot.png]]'))
assert.ok(md.includes('- [[03 - Work/06 - Work Reqeust/Attach/20261214-153000-ab12/doc.zip]]'))
assert.ok(!/^#{1,6} .*\n\n/m.test(md), '제목 아래 빈 줄 금지')
assert.strictEqual(T.noteFileName_(p, now), '2026-12-14 । 업무요청 । 사이트 수정 । 홍_길동.md')
console.log('SELFTEST OK')
