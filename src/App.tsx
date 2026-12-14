import { useState, useSyncExternalStore } from 'react'
import { CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, FileUp, Globe, KeyRound, User, X } from 'lucide-react'

import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassDateReel } from '@/components/liquid-glass/glass-date-reel'
import {
  GlassDropdownMenu,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuSeparator,
  GlassDropdownMenuTrigger,
} from '@/components/liquid-glass/glass-dropdown-menu'
import { GlassSearch, type GlassSearchLayer } from '@/components/liquid-glass/glass-search'
import { sweepFrom, sweepPage } from '@/components/liquid-glass/glass-sweep'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { submitRequest, type RequestPayload } from '@/lib/submit'

const DEPARTMENTS = ['세일즈', 'R&D', '디자인', '경영지원', 'MRO', '기타']
const DEV = '사이트 및 전산 등 । 개발요청'
const FIX = '사이트 및 전산 등 । 수정 및 버그수정'
const REQUEST_TYPES = [DEV, FIX, '콘텐츠', '마케팅', '기타']
const MAX_BYTES = 50 * 1024 * 1024

type TabKey = 'dev' | 'fix' | 'etc'
const TABS: { value: TabKey; label: string }[] = [
  { value: 'dev', label: DEV },
  { value: 'fix', label: FIX },
  { value: 'etc', label: '콘텐츠, 마케팅, 기타' },
]
// 요청내용 → 탭 매핑 (미선택이면 1번 탭)
const tabOf = (type: string): TabKey => (type === DEV || type === '' ? 'dev' : type === FIX ? 'fix' : 'etc')

type Values = { dev: { body: string }; fix: { site: string; account: string; body: string }; etc: { body: string } }
const emptyValues: Values = { dev: { body: '' }, fix: { site: '', account: '', body: '' }, etc: { body: '' } }

// 탭별 항목 정의: 키, 라벨, 단문/장문, placeholder
const FIELDS: Record<TabKey, { key: string; label: string; long?: boolean; placeholder?: string }[]> = {
  dev: [{ key: 'body', label: '1. 만들고자 하는 웹페이지 또는 서비스, 프로그램을 상세하게 기술하여 주세요.', long: true }],
  fix: [
    { key: 'site', label: '1. 사이트명', placeholder: 'ex. 보증서 사이트' },
    { key: 'account', label: '2. 계정의 유형', placeholder: 'ex. 관리자, 대리점 계정' },
    { key: 'body', label: '3. 상세내용 입력', long: true },
  ],
  etc: [{ key: 'body', label: '1. 필요한 사항을 상세하게 입력하여 주세요.', long: true }],
}

const SEARCH_LAYERS: Record<string, GlassSearchLayer[]> = {
  name: [{ value: 'name', label: '이름', icon: <User /> }],
  site: [{ value: 'site', label: '사이트', icon: <Globe />, items: [{ value: 'warranty', label: '보증서 사이트' }] }],
  account: [
    {
      value: 'account',
      label: '계정',
      icon: <KeyRound />,
      items: [
        { value: 'admin', label: '관리자' },
        { value: 'agency', label: '대리점 계정' },
      ],
    },
  ],
}

const pad = (n: number) => String(n).padStart(2, '0')
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const today = toIso(new Date())
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)}MB`

const glassCard = 'rounded-[28px] border border-white/60 bg-white/40 shadow-[0_8px_40px_rgba(80,70,160,0.15)] backdrop-blur-2xl'
// 단문 입력(GlassSearch field 모드)과 textarea가 함께 쓰는 납작한 글라스 스타일
const fieldLook = 'rounded-3xl border border-white/70 bg-linear-to-b from-white/70 to-white/35 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(0,0,0,0.04)] focus-within:ring-2 focus-within:ring-[#3291FF]'
const glassText = `w-full ${fieldLook} px-4 py-3 text-[16px] text-neutral-900 outline-none placeholder:text-neutral-500`

function Field({ label, required, error, className = '', children }: { label: string; required?: boolean; error?: string; className?: string; children: React.ReactNode }) {
  const numbered = /^(\d+\.)\s+(.*)$/.exec(label)
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {/* "1. ..." 같은 번호 라벨은 줄바꿈 시 번호 뒤 첫 글자 위치에 맞춰 들여쓴다 */}
      <div className="flex gap-1 text-[15px] font-semibold text-neutral-800">
        {numbered && <span className="shrink-0">{numbered[1]}</span>}
        <span>
          {numbered ? numbered[2] : label}
          {required && <span className="ml-1 text-rose-500">*</span>}
        </span>
      </div>
      {children}
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
    </div>
  )
}

// 레이아웃 전환은 CSS(lg:)로 하고, 이 훅은 GlassTabs의 orientation prop만 바꾼다 (트리는 그대로)
// 가로 탭은 라벨 3개가 한 줄에 들어갈 만큼 넓을 때(1200px+)만 쓴다. 1024~1199는 레이아웃은 PC, 탭만 세로
const WIDE = '(min-width:1200px)'
function useIsWide() {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(WIDE)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => matchMedia(WIDE).matches,
    () => false,
  )
}

// 달력 (읽기 쉬운 월 보기). 릴과 같은 dueDate를 공유하므로 서로 따라간다
function DueCalendar({ value, onPick }: { value: string; onPick: (iso: string) => void }) {
  const [view, setView] = useState(value.slice(0, 7))
  const [seen, setSeen] = useState(value)
  // 릴이나 클릭으로 값이 바뀌면 달력도 그 달로 이동 (렌더 중 상태 보정)
  if (seen !== value) {
    setSeen(value)
    setView(value.slice(0, 7))
  }
  const [y, m] = view.split('-').map(Number)
  const first = new Date(y, m - 1, 1).getDay()
  const days = new Date(y, m, 0).getDate()
  const move = (delta: number) => {
    const d = new Date(y, m - 1 + delta, 1)
    setView(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`)
  }
  const nav = 'grid size-6 place-items-center rounded-full outline-none hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-[#3291FF] disabled:opacity-30 disabled:hover:bg-transparent'
  return (
    <div className="min-w-0 flex-1 select-none">
      <div className="mb-1 flex items-center justify-between">
        <button type="button" aria-label="이전 달" className={nav} disabled={view <= today.slice(0, 7)} onClick={() => move(-1)}>
          <ChevronLeft className="size-4" />
        </button>
        <span className="text-xs font-semibold text-neutral-800">{y}년 {m}월</span>
        <button type="button" aria-label="다음 달" className={nav} onClick={() => move(1)}>
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px]">
        {['일', '월', '화', '수', '목', '금', '토'].map((w, i) => (
          <span key={w} className={`py-0.5 font-medium ${i === 0 ? 'text-rose-500' : i === 6 ? 'text-blue-500' : 'text-neutral-500'}`}>{w}</span>
        ))}
        {Array.from({ length: first }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = i + 1
          const iso = `${view}-${pad(d)}`
          const dow = (first + i) % 7
          const past = iso < today
          const picked = iso === value
          const date = new Date(y, m - 1, d)
          return (
            <button
              key={iso}
              type="button"
              disabled={past}
              aria-label={`${y}년 ${m}월 ${d}일 ${date.toLocaleDateString('ko-KR', { weekday: 'long' })}`}
              aria-pressed={picked}
              onClick={() => onPick(iso)}
              className={`mx-auto grid size-[22px] place-items-center rounded-full text-xs tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] ${
                picked ? 'bg-neutral-900 font-semibold text-white' : `${dow === 0 ? 'text-rose-500' : dow === 6 ? 'text-blue-500' : 'text-neutral-800'} hover:bg-black/10`
              } ${iso === today && !picked ? 'ring-1 ring-neutral-500' : ''} ${past ? 'cursor-not-allowed opacity-30 hover:bg-transparent' : ''}`}
            >
              {d}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// 번호 배지 + 제목이 달린 섹션
function Section({ n, title, className = '', children }: { n: string; title: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`flex flex-col gap-5 ${className}`}>
      <h2 className="flex items-center gap-2.5 text-[17px] font-bold text-neutral-900">
        <span className="grid h-6 min-w-6 place-items-center rounded-full bg-neutral-900 px-1.5 text-xs font-semibold text-white">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  )
}

// GlassSearch를 단문 텍스트 입력으로 쓴다 (field 모드: 포커스 중에만 패널, 선택하면 라벨이 입력창에 들어감).
function ShortField({ label, layers, onChange, placeholder }: { label: string; layers: GlassSearchLayer[]; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <GlassSearch
      field
      className={fieldLook}
      label={label}
      placeholder={placeholder ?? label}
      layers={layers}
      onQueryChange={onChange}
      onAction={(item) => onChange(item.label)}
    />
  )
}

function Dropdown({ value, options, onSelect, label, separatorBefore }: { value: string; options: string[]; onSelect: (v: string) => void; label: string; separatorBefore?: string }) {
  return (
    <GlassDropdownMenu>
      <GlassDropdownMenuTrigger aria-label={label} className="!w-full !justify-between">
        <span className={value ? '' : 'text-neutral-500'}>{value || '선택하세요'}</span>
        <ChevronDown />
      </GlassDropdownMenuTrigger>
      {/* 메뉴 폭 = 트리거 폭 (UI SDK가 넘겨주는 --anchor-width) */}
      <GlassDropdownMenuContent align="start" className="w-(--anchor-width)">
        {options.flatMap((o) => [
          ...(o === separatorBefore ? [<GlassDropdownMenuSeparator key={`sep-${o}`} />] : []),
          <GlassDropdownMenuItem key={o} onSelect={() => onSelect(o)}>
            {o}
          </GlassDropdownMenuItem>,
        ])}
      </GlassDropdownMenuContent>
    </GlassDropdownMenu>
  )
}

function RequestForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('')
  const [department, setDepartment] = useState('')
  const [requestType, setRequestType] = useState('')
  const [tab, setTab] = useState<TabKey>('dev')
  const [values, setValues] = useState<Values>(emptyValues)
  const [dueDate, setDueDate] = useState(today)
  const [files, setFiles] = useState<File[]>([])
  const [fileError, setFileError] = useState('')
  const [flagged, setFlagged] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  const activeTab = tabOf(requestType)
  const setValue = (key: string, v: string) => setValues((s) => ({ ...s, [tab]: { ...s[tab], [key]: v } }))
  const pickType = (t: string) => {
    setRequestType(t)
    setTab(tabOf(t)) // 요청내용을 고르면 탭이 따라간다 (탭 클릭은 요청내용을 바꾸지 않는다)
  }

  function addFiles(list: FileList | null) {
    if (!list) return
    const errs: string[] = []
    let total = files.reduce((s, f) => s + f.size, 0)
    const next = [...files]
    for (const f of Array.from(list)) {
      if (f.size > MAX_BYTES) errs.push(`"${f.name}" 파일이 50MB를 넘어 첨부할 수 없어요. (${mb(f.size)})`)
      else if (total + f.size > MAX_BYTES) errs.push(`"${f.name}" 파일을 추가하면 전체 용량이 50MB를 넘어요.`)
      else {
        next.push(f)
        total += f.size
      }
    }
    setFiles(next)
    setFileError(errs.join('\n'))
  }

  // 현재 값 기준 오류 계산 (순수 함수)
  function check() {
    const e: Record<string, string> = {}
    if (!name.trim()) e.name = '이름을 입력해 주세요.'
    if (!department) e.department = '요청부서를 선택해 주세요.'
    if (!requestType) e.requestType = '요청내용을 선택해 주세요.'
    else {
      // 요청내용과 맞는 탭의 항목만 필수 검사
      const v = values[activeTab] as Record<string, string>
      for (const f of FIELDS[activeTab]) if (!v[f.key]?.trim()) e[`d.${f.key}`] = '필수 항목이에요.'
    }
    if (!dueDate || dueDate < today) e.dueDate = '오늘 이후 날짜를 선택해 주세요.'
    return e
  }
  // 제출 시 표시한 오류 키 중 지금도 유효하지 않은 것만 보여준다 (값이 채워지면 바로 사라짐)
  const current = check()
  const errors = Object.fromEntries(Object.entries(current).filter(([k]) => flagged.includes(k)))

  function validate() {
    setFlagged(Object.keys(current))
    if (Object.keys(current).length && requestType) setTab(activeTab)
    return Object.keys(current).length === 0
  }

  function open(button: Element) {
    const v = values[activeTab] as Record<string, string>
    const data: RequestPayload = {
      name: name.trim(),
      department,
      requestType,
      detail: Object.fromEntries(FIELDS[activeTab].map((f) => [f.label, v[f.key].trim()])),
      dueDate,
      files,
    }
    setSubmitting(true)
    setSubmitError('')
    let ok = true
    // 실패해도 sweep이 정상 종료되도록 여기서 삼키고, 성공했을 때만 화면을 바꾼다
    const work = submitRequest(data)
      .catch(() => {
        ok = false
        setSubmitError('요청 전송에 실패했어요. 입력한 내용은 그대로 두었으니 다시 시도해 주세요.')
      })
      .finally(() => setSubmitting(false))
    const change = () => {
      if (ok) onDone()
    }
    if (!sweepPage({ ...sweepFrom(button), work, change })) work.then(change)
  }

  const shown = values[tab] as Record<string, string>
  const isWide = useIsWide()

  // 좌/우 래퍼는 모바일에서 contents라 자식들이 한 열로 합쳐지고 order로 순서를 맞춘다 (같은 트리, CSS만 전환)
  return (
    <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-10">
      <div className="contents lg:flex lg:flex-col lg:gap-8">
        <Section n="01" title="요청 정보" className="order-1">
          <Field label="이름" required error={errors.name}>
            <ShortField label="이름" placeholder="이름을 입력하세요" layers={SEARCH_LAYERS.name} onChange={setName} />
          </Field>
          <Field label="요청부서" required error={errors.department}>
            <Dropdown label="요청부서" value={department} options={DEPARTMENTS} onSelect={setDepartment} separatorBefore="기타" />
          </Field>
          <Field label="요청내용" required error={errors.requestType}>
            <Dropdown label="요청내용" value={requestType} options={REQUEST_TYPES} onSelect={pickType} separatorBefore="기타" />
          </Field>
        </Section>

        <Section n="03" title="일정" className="order-3">
          <Field label="완료 희망일자" required error={errors.dueDate}>
            <div className={`${glassCard} flex items-start gap-2 p-2`}>
              <GlassDateReel className="shrink-0" mode="date" locale="ko-KR" min={today} value={dueDate} onValueChange={(v) => setDueDate(v ?? '')} aria-label="완료 희망일자" />
              {/* 달력 날짜 바로 아래(카드 안 흰 영역)에 일정 안내 문구를 둔다 */}
              <div className="flex min-w-0 flex-1 flex-col gap-2 self-stretch">
                <DueCalendar value={dueDate} onPick={setDueDate} />
                <p className="mt-auto px-3 pb-1 text-[11px] leading-snug break-keep text-neutral-500">
                  특정 일자를 희망하시더라도 업무의 내용과 담당자의 스케쥴에 따라 일정은 유동적으로 변동될 수 있으며 이 경우 일정이 조정될 수 있습니다.
                </p>
              </div>
            </div>
          </Field>
        </Section>
      </div>

      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-8">
        <Section n="02" title="상세 요청내용" className="order-2 lg:flex-1">
          <div className={`${glassCard} flex flex-col gap-5 p-4 sm:p-5 lg:flex-1`}>
            <GlassTabs aria-label="상세 요청내용 탭" orientation={isWide ? 'horizontal' : 'vertical'} className="w-full justify-center" value={tab} onValueChange={setTab} options={TABS} />
            {requestType && tab !== activeTab && <p className="text-sm text-neutral-600">선택한 요청내용과 다른 탭이에요. 전송에는 포함되지 않아요.</p>}
            {FIELDS[tab].map((f) => (
              <Field key={`${tab}.${f.key}`} className={f.long ? 'lg:min-h-0 lg:flex-1' : ''} label={f.label} required={tab === activeTab && !!requestType} error={tab === activeTab ? errors[`d.${f.key}`] : undefined}>
                {f.long ? (
                  <textarea rows={6} className={`${glassText} resize-y lg:min-h-28 lg:flex-[1_1_7rem]`} value={shown[f.key]} onChange={(e) => setValue(f.key, e.target.value)} />
                ) : (
                  <ShortField label={f.label} placeholder={f.placeholder} layers={SEARCH_LAYERS[f.key]} onChange={(v) => setValue(f.key, v)} />
                )}
              </Field>
            ))}
          </div>
        </Section>

        <Section n="04" title="파일첨부" className="order-4">
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              addFiles(e.dataTransfer.files)
            }}
            className={`${glassCard} flex cursor-pointer flex-col items-center gap-2 border-dashed px-4 py-8 text-center text-sm text-neutral-700 focus-within:ring-2 focus-within:ring-[#3291FF]`}
          >
            <FileUp className="size-6" />
            <span>파일을 끌어다 놓거나 눌러서 선택하세요</span>
            <span className="text-xs text-neutral-500">파일당 최대 50MB, 전체 합계 50MB</span>
            <input
              type="file"
              multiple
              className="sr-only"
              onChange={(e) => {
                addFiles(e.target.files)
                e.target.value = '' // 같은 파일을 다시 고를 수 있게 비운다
              }}
            />
          </label>
          {fileError && <p role="alert" className="text-sm whitespace-pre-line text-rose-600">{fileError}</p>}
          {files.length > 0 && (
            <ul className="flex flex-col gap-2">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-3 rounded-2xl border border-white/60 bg-white/45 px-4 py-2 text-sm backdrop-blur-xl">
                  <span className="min-w-0 truncate">{f.name} <span className="text-neutral-500">({mb(f.size)})</span></span>
                  <button type="button" aria-label={`${f.name} 삭제`} className="shrink-0 rounded-full p-1 hover:bg-black/10" onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* 모바일은 하단 고정 바, lg에서는 우측 열 04 아래의 일반 요소(파일첨부 박스와 같은 폭) (같은 버튼 하나) */}
        <div className="fixed inset-x-0 bottom-0 z-30 order-5 flex flex-col gap-2 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:static lg:z-auto lg:p-0">
          {submitError && <p role="alert" className="text-sm text-rose-600 self-center text-center rounded-full bg-white/90 px-3 py-1 shadow-sm lg:rounded-none lg:bg-transparent lg:p-0 lg:shadow-none">{submitError}</p>}
          {Object.keys(errors).length > 0 && <p role="alert" className="text-sm text-rose-600 self-center text-center rounded-full bg-white/90 px-3 py-1 shadow-sm lg:rounded-none lg:bg-transparent lg:p-0 lg:shadow-none">필수 항목을 확인해 주세요.</p>}
          <GlassButton size="lg" className="w-full" disabled={submitting} onClick={(e) => validate() && open(e.currentTarget)}>
            {submitting ? '전송 중...' : '요청하기'}
          </GlassButton>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [done, setDone] = useState(false)
  return (
    <div className="relative min-h-dvh overflow-x-clip">
      {/* 회색 바탕 + 격자 (유리 굴절이 보이도록 선을 남겨 둔다) */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 bg-[#e9eaec]">
        <div
          className="absolute inset-0 opacity-50"
          style={{
            backgroundImage: 'linear-gradient(to right, #b8bbc2 1px, transparent 1px), linear-gradient(to bottom, #b8bbc2 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
      </div>
      <main className={`mx-auto w-full px-3 pt-6 pb-36 sm:px-4 lg:px-6 lg:py-12 ${done ? 'max-w-[560px] lg:pt-24' : 'max-w-[1120px]'}`}>
        {/* 카드 blur는 형제 레이어로 분리: backdrop-filter가 조상에 있으면 position:fixed 하단 바가 카드 기준으로 붙는다 */}
        <div className={`${glassCard.replace('backdrop-blur-2xl', '')} relative isolate p-5 lg:p-10`}>
          <div aria-hidden className="absolute inset-0 -z-10 rounded-[28px] backdrop-blur-2xl" />
          {done ? (
            <div className="flex flex-col items-center gap-5 py-10 text-center">
              <CheckCircle2 className="size-14 text-emerald-600" />
              <h1 className="text-2xl font-bold">요청이 접수되었습니다</h1>
              <p className="text-neutral-700">담당자가 확인 후 연락드릴게요.</p>
              <GlassButton size="lg" onClick={() => setDone(false)}>
                새 요청 작성
              </GlassButton>
            </div>
          ) : (
            <>
              <header className="mb-8 flex flex-col gap-1 lg:mb-10 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <h1 className="text-xl font-bold lg:text-3xl">업무 요청서</h1>
                  <p className="mt-1 text-sm text-neutral-600">요청 내용을 작성해 주시면 확인 후 진행해 드려요.</p>
                </div>
                <p className="text-sm text-neutral-600">
                  <span className="text-rose-500">*</span> 표시는 필수 항목이에요.
                </p>
              </header>
              <RequestForm onDone={() => setDone(true)} />
            </>
          )}
        </div>
      </main>
    </div>
  )
}
