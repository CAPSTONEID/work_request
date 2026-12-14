/**
 * 업무 요청서(work-req.capstone.id) → Dropbox 옵시디언 볼트 릴레이
 *
 * 흐름
 *  1) action=uploadLinks : 첨부파일 이름을 받아 Dropbox 임시 업로드 링크를 발급한다.
 *                          브라우저는 이 링크로 파일을 Dropbox에 직접 올린다(Apps Script 50MB 한도 우회).
 *  2) action=submit      : 요청 내용을 옵시디언 노트(.md)로 만들어 볼트에 저장하고 Gmail 알림을 보낸다.
 *
 * 스크립트 속성(프로젝트 설정 > 스크립트 속성)
 *  DROPBOX_APP_KEY, DROPBOX_APP_SECRET, DROPBOX_REFRESH_TOKEN (필수)
 *  NOTIFY_EMAIL (선택, 비우면 스크립트 소유자 메일로 보냄)
 */

// Dropbox 기준 경로 (로컬 ~/Library/CloudStorage/Dropbox 가 Dropbox 루트 '/')
const REQUEST_DIR = '/Obsidian/SiNSRA2/03 - Work/06 - Work Reqeust'
const ATTACH_DIR = REQUEST_DIR + '/_attachments'
const VAULT_ROOT = '/Obsidian/SiNSRA2/' // 노트 안 위키링크는 볼트 기준 경로로 쓴다

const MAX_FILES = 20
const MAX_TEXT = 5000 // 항목당 최대 글자 수
const RATE_LIMIT = 30 // 1시간에 받을 최대 요청 수 (공개 엔드포인트 남용 방지)
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|pdf)$/i // 노트에 미리보기(![[ ]])로 넣을 확장자

/* ───────────── 웹앱 진입점 ───────────── */

function doPost(e) {
  try {
    // 프론트는 CORS 사전요청을 피하려고 text/plain 으로 JSON 문자열을 보낸다
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}')
    rateLimit_()
    if (body.action === 'uploadLinks') return json_(uploadLinks_(body))
    if (body.action === 'submit') return json_(submit_(body))
    throw new Error('알 수 없는 action')
  } catch (err) {
    console.error(err)
    return json_({ ok: false, error: String(err && err.message ? err.message : err) })
  }
}

function doGet() {
  return json_({ ok: true, service: 'work-request-relay' })
}

/* ───────────── action 처리 ───────────── */

function uploadLinks_(body) {
  const names = Array.isArray(body.files) ? body.files : []
  if (!names.length) throw new Error('첨부파일이 없습니다')
  if (names.length > MAX_FILES) throw new Error('첨부파일은 최대 ' + MAX_FILES + '개입니다')

  const reqId = attachFolder_(body.name) // 첨부 폴더명 = 'YYYY-MM-DD HHmm 요청자'
  const finalNames = uniqueNames_(names.map(safeName_))
  const uploads = finalNames.map(function (name) {
    const res = dropbox_('https://api.dropboxapi.com/2/files/get_temporary_upload_link', {
      commit_info: { path: ATTACH_DIR + '/' + reqId + '/' + name, mode: 'add', autorename: false, mute: true },
      duration: 3600,
    })
    return { name: name, link: res.link }
  })
  return { ok: true, reqId: reqId, uploads: uploads }
}

function submit_(body) {
  const p = validate_(body)
  const md = buildNote_(p, new Date())
  const fileName = noteFileName_(p, new Date())
  const meta = dropboxUpload_(REQUEST_DIR + '/' + fileName, md)
  notify_(p, meta.path_display || fileName)
  return { ok: true, note: meta.path_display || fileName }
}

/* ───────────── 입력 검증 (신뢰 경계) ───────────── */

function validate_(b) {
  const str = function (v, label) {
    const s = String(v == null ? '' : v).trim()
    if (!s) throw new Error(label + ' 값이 없습니다')
    if (s.length > MAX_TEXT) throw new Error(label + ' 값이 너무 깁니다')
    return s
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.dueDate))) throw new Error('완료 희망일자 형식이 잘못됐습니다')
  if (b.reqId && (!/^\d{4}-\d{2}-\d{2} \d{4} \S/.test(String(b.reqId)) || safeName_(b.reqId) !== String(b.reqId))) throw new Error('reqId 형식이 잘못됐습니다')

  const detail = {}
  Object.keys(b.detail || {}).slice(0, 10).forEach(function (k) {
    detail[str(k, '항목명')] = String(b.detail[k] == null ? '' : b.detail[k]).trim().slice(0, MAX_TEXT)
  })
  const files = (Array.isArray(b.files) ? b.files : []).slice(0, MAX_FILES).map(safeName_)
  if (files.length && !b.reqId) throw new Error('첨부파일 reqId 가 없습니다')

  return {
    name: str(b.name, '이름'),
    department: str(b.department, '요청부서'),
    requestType: str(b.requestType, '요청내용'),
    detail: detail,
    dueDate: b.dueDate,
    reqId: b.reqId ? String(b.reqId) : '',
    files: files,
  }
}

/* ───────────── 노트 만들기 (순수 함수, node 셀프테스트 대상) ───────────── */

// 속성은 '98 - templates/3. 업무일정 기본 속성' 템플릿 키만 사용한다
function buildNote_(p, now) {
  const q = function (s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"' }
  const lines = [
    '---',
    '참고: 진행예정 । 일정진행 । 진행완료',
    '진행상태: 요청접수', // 볼트 Status Auto Move 규칙에 없는 값이라 06 폴더에 남는다 (진행예정으로 바꾸면 01 - Project로 이동)
    '시작: ' + kst_(now, "yyyy-MM-dd'T'HH:mm:ss"),
    '종료: ' + p.dueDate + 'T18:00:00',
    '설명: ' + q('👉 ' + p.department + ' । ' + p.requestType + ' 요청'),
    '캘린더선택:',
    '  - Reqeust',
    'tags:',
    '  - 업무',
    '  - 업무요청',
    '커버:',
    '상위업무:',
    '연결노트:',
    '담당 및 관련자:',
    '  - ' + q(p.name),
    'banner: "linear-gradient(180deg, #008381 0%, #e6e6e6 100%)"',
    '관련링크:',
    '상위노트:',
    '  - "[[06 - Work Reqeust]]"',
    '---',
    '#### 요청 정보',
    '- 요청자 : ' + p.name,
    '- 요청부서 : ' + p.department,
    '- 요청내용 : ' + p.requestType,
    '- 완료 희망일자 : ' + p.dueDate,
    '- 접수 : ' + kst_(now, 'yyyy-MM-dd HH:mm'),
  ]
  Object.keys(p.detail).forEach(function (label) {
    lines.push('#### ' + label.replace(/^\d+\.\s*/, ''))
    lines.push(p.detail[label] || '-')
  })
  if (p.files.length) {
    lines.push('#### 첨부파일')
    p.files.forEach(function (f) {
      const target = (ATTACH_DIR + '/' + p.reqId + '/' + f).replace(VAULT_ROOT, '').replace(/^\//, '')
      lines.push((IMAGE_EXT.test(f) ? '![[' : '- [[') + target + ']]')
    })
  }
  return lines.join('\n') + '\n'
}

// 'YYYY-MM-DD । “홍길동” 의 요청업무.md' (곧은따옴표 " 는 옵시디언 파일명에 못 써서 둥근따옴표 사용)
function noteFileName_(p, now) {
  return kst_(now, 'yyyy-MM-dd') + ' । “' + safeName_(p.name) + '” 의 요청업무.md'
}

// 파일·위키링크에 못 쓰는 문자 제거
function safeName_(s) {
  const n = String(s == null ? '' : s).replace(/[\\/:*?"<>|#^\[\]\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim().slice(0, 120)
  return n || 'file'
}

// 같은 요청 안에서 이름이 겹치면 '이름 (2).확장자' 로 바꾼다
function uniqueNames_(names) {
  const seen = {}
  return names.map(function (n) {
    let out = n
    let i = 2
    while (seen[out.toLowerCase()]) {
      const dot = n.lastIndexOf('.')
      out = dot > 0 ? n.slice(0, dot) + ' (' + i + ')' + n.slice(dot) : n + ' (' + i + ')'
      i++
    }
    seen[out.toLowerCase()] = true
    return out
  })
}

/* ───────────── 알림 ───────────── */

function notify_(p, notePath) {
  try {
    const to = PropertiesService.getScriptProperties().getProperty('NOTIFY_EMAIL') || Session.getEffectiveUser().getEmail()
    const body = [
      '새 업무 요청이 접수됐습니다.',
      '',
      '요청자 : ' + p.name + ' (' + p.department + ')',
      '요청내용 : ' + p.requestType,
      '완료 희망일자 : ' + p.dueDate,
      '첨부파일 : ' + (p.files.length ? p.files.join(', ') : '없음'),
      '',
    ]
    Object.keys(p.detail).forEach(function (k) { body.push('[' + k + ']', p.detail[k], '') })
    body.push('노트 : ' + notePath)
    MailApp.sendEmail(to, '[업무요청] ' + p.requestType + ' । ' + p.name, body.join('\n'))
  } catch (err) {
    console.error('알림 메일 실패', err) // 노트는 이미 저장됐으므로 요청 자체는 성공 처리
  }
}

/* ───────────── Dropbox ───────────── */

function dropbox_(url, payload) {
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken_() },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  })
  if (res.getResponseCode() !== 200) throw new Error('Dropbox 오류 ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 300))
  return JSON.parse(res.getContentText())
}

function dropboxUpload_(path, text) {
  const res = UrlFetchApp.fetch('https://content.dropboxapi.com/2/files/upload', {
    method: 'post',
    contentType: 'application/octet-stream',
    headers: {
      Authorization: 'Bearer ' + accessToken_(),
      // HTTP 헤더는 ASCII만 허용 → 한글은 \uXXXX 로 이스케이프 (Dropbox 규칙)
      'Dropbox-API-Arg': asciiJson_({ path: path, mode: 'add', autorename: true, mute: false }),
    },
    payload: Utilities.newBlob(text, 'text/markdown').getBytes(),
    muteHttpExceptions: true,
  })
  if (res.getResponseCode() !== 200) throw new Error('노트 저장 실패 ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 300))
  return JSON.parse(res.getContentText())
}

// 액세스 토큰은 4시간 유효 → 3시간 캐시
function accessToken_() {
  const cache = CacheService.getScriptCache()
  const cached = cache.get('dbx_token')
  if (cached) return cached
  const props = PropertiesService.getScriptProperties()
  const res = UrlFetchApp.fetch('https://api.dropboxapi.com/oauth2/token', {
    method: 'post',
    payload: {
      grant_type: 'refresh_token',
      refresh_token: mustProp_(props, 'DROPBOX_REFRESH_TOKEN'),
      client_id: mustProp_(props, 'DROPBOX_APP_KEY'),
      client_secret: mustProp_(props, 'DROPBOX_APP_SECRET'),
    },
    muteHttpExceptions: true,
  })
  if (res.getResponseCode() !== 200) throw new Error('Dropbox 토큰 갱신 실패 ' + res.getContentText().slice(0, 200))
  const token = JSON.parse(res.getContentText()).access_token
  cache.put('dbx_token', token, 3 * 60 * 60)
  return token
}

/* ───────────── 유틸 ───────────── */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}

function kst_(date, fmt) {
  return Utilities.formatDate(date, 'Asia/Seoul', fmt)
}

function attachFolderName_(name, now) {
  const n = String(name == null ? '' : name).trim()
  if (!n) throw new Error('이름 값이 없습니다')
  return kst_(now, 'yyyy-MM-dd HHmm') + ' ' + safeName_(n)
}

// 같은 사람이 같은 분에 두 번 보내면 ' (2)' 를 붙여 폴더를 나눈다 (파일명 충돌 방지)
function attachFolder_(name) {
  const base = attachFolderName_(name, new Date())
  for (let i = 1; i < 10; i++) {
    const folder = i === 1 ? base : base + ' (' + i + ')'
    if (!dropboxExists_(ATTACH_DIR + '/' + folder)) return folder
  }
  throw new Error('첨부 폴더를 만들 수 없습니다')
}

function dropboxExists_(path) {
  const res = UrlFetchApp.fetch('https://api.dropboxapi.com/2/files/get_metadata', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken_() },
    payload: JSON.stringify({ path: path }),
    muteHttpExceptions: true,
  })
  if (res.getResponseCode() === 200) return true
  if (res.getResponseCode() === 409 && res.getContentText().indexOf('not_found') >= 0) return false
  throw new Error('Dropbox 오류 ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 300))
}

function asciiJson_(obj) {
  return JSON.stringify(obj).replace(/[\u007f-￿]/g, function (c) {
    return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4)
  })
}

function mustProp_(props, key) {
  const v = props.getProperty(key)
  if (!v) throw new Error('스크립트 속성 ' + key + ' 이(가) 비어 있습니다')
  return v
}

// shortcut: 전역 카운터라 정상 사용자도 함께 막힌다, 사내 요청이 시간당 30건을 넘기면 RATE_LIMIT 상향
function rateLimit_() {
  const cache = CacheService.getScriptCache()
  const key = 'rate_' + kst_(new Date(), 'yyyyMMddHH')
  const n = Number(cache.get(key) || 0) + 1
  if (n > RATE_LIMIT) throw new Error('요청이 너무 많습니다. 잠시 후 다시 시도해 주세요')
  cache.put(key, String(n), 3600)
}

/* ───────────── 최초 1회 설정용 (편집기에서 직접 실행) ───────────── */

// 1) 실행 → 로그에 나온 주소를 브라우저에서 열고 '허용' → 화면의 코드를 복사
function step1_getAuthUrl() {
  const key = mustProp_(PropertiesService.getScriptProperties(), 'DROPBOX_APP_KEY')
  console.log('https://www.dropbox.com/oauth2/authorize?client_id=' + key + '&response_type=code&token_access_type=offline')
}

// 2) 스크립트 속성 DROPBOX_AUTH_CODE 에 코드를 넣고 실행 → refresh token 저장
function step2_saveRefreshToken() {
  const props = PropertiesService.getScriptProperties()
  const res = UrlFetchApp.fetch('https://api.dropboxapi.com/oauth2/token', {
    method: 'post',
    payload: {
      code: mustProp_(props, 'DROPBOX_AUTH_CODE'),
      grant_type: 'authorization_code',
      client_id: mustProp_(props, 'DROPBOX_APP_KEY'),
      client_secret: mustProp_(props, 'DROPBOX_APP_SECRET'),
    },
    muteHttpExceptions: true,
  })
  const data = JSON.parse(res.getContentText())
  if (!data.refresh_token) throw new Error('발급 실패 : ' + res.getContentText())
  props.setProperty('DROPBOX_REFRESH_TOKEN', data.refresh_token)
  props.deleteProperty('DROPBOX_AUTH_CODE') // 코드는 1회용
  CacheService.getScriptCache().remove('dbx_token')
  console.log('refresh token 저장 완료')
}

// 3) 연결 확인 : 계정 이름과 요청 폴더 존재 여부를 로그로 보여준다 (아무것도 쓰지 않음)
function step3_test() {
  console.log('계정 : ' + dropbox_('https://api.dropboxapi.com/2/users/get_current_account', null).name.display_name)
  console.log('폴더 : ' + dropbox_('https://api.dropboxapi.com/2/files/get_metadata', { path: REQUEST_DIR }).path_display)
}
