export type RequestPayload = {
  name: string
  department: string
  requestType: string
  /** 요청내용과 맞는 활성 탭의 항목만 담는다 (항목 라벨 → 입력값) */
  detail: Record<string, string>
  /** YYYY-MM-DD */
  dueDate: string
  files: File[]
}

// Apps Script 웹앱 배포 URL (apps-script/SETUP.md 4단계에서 받은 /exec 주소)
const GAS_URL = 'https://script.google.com/macros/s/AKfycbz9mRvjSOgDkSTuhK33qAg4N4Wrvt6SBV28fxoCu69Pia7W4adpXa7gdFyiAyFLtMy9kw/exec'

// text/plain 으로 보내야 CORS 사전요청(OPTIONS)이 생기지 않는다 (Apps Script는 OPTIONS 미지원)
async function callScript<T>(body: unknown): Promise<T> {
  const res = await fetch(GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
  const data = await res.json()
  if (!data.ok) throw new Error(data.error || '전송 실패')
  return data as T
}

export async function submitRequest(payload: RequestPayload): Promise<void> {
  const { files, ...rest } = payload
  let reqId: string | undefined
  let names: string[] = []

  if (files.length) {
    // 1) 임시 업로드 링크를 받아 브라우저에서 Dropbox로 직접 올린다
    const r = await callScript<{ reqId: string; uploads: { name: string; link: string }[] }>({ action: 'uploadLinks', name: rest.name, files: files.map((f) => f.name) })
    await Promise.all(
      r.uploads.map(async (u, i) => {
        const res = await fetch(u.link, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: files[i] })
        if (!res.ok) throw new Error(`${files[i].name} 업로드 실패`)
      }),
    )
    reqId = r.reqId
    names = r.uploads.map((u) => u.name)
  }

  // 2) 노트 생성 + 알림 메일
  await callScript({ action: 'submit', ...rest, reqId, files: names })
}
