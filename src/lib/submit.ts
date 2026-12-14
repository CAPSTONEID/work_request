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

// 백엔드(Apps Script + Dropbox 임시 업로드 링크)가 이 스텁을 대체한다.
export async function submitRequest(payload: RequestPayload): Promise<void> {
  console.log('[submitRequest]', { ...payload, files: payload.files.map((f) => ({ name: f.name, size: f.size })) })
  await new Promise((resolve) => setTimeout(resolve, 1200))
}
