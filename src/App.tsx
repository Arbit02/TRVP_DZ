import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { demo, load, request, updateDemo, type Data, type Interview, type Specialist } from './findhead'

const paths = {
  people: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m7-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8m13 10v-2a4 4 0 0 0-3-4m-2-12a4 4 0 0 1 0 8',
  calendar: 'M6 5h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2-3v6m8-6v6M4 11h16m-11 5h2m3 0h2',
  layers: 'm12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  plus: 'M12 5v14M5 12h14',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-2 4 6 6',
  edit: 'm14 5 5 5M4 20l4-.8L20 7a2.1 2.1 0 0 0-3-3L5 16Z',
  trash: 'M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3',
  down: 'm6 9 6 6 6-6',
  swap: 'M3 8h17m-4-4 4 4-4 4m5 4H4m4-4-4 4 4 4',
  close: 'm6 6 12 12M18 6 6 18',
  mark: 'M5 20V4h14M9 20V8h10m-6 12v-8h6',
} as const
type IconName = keyof typeof paths
function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d={paths[name]} /></svg>
}

const sections = {
  specialists: { label: 'Специалисты', title: 'Технические специалисты', subtitle: 'Компетенции, рабочие часы и загрузка команды.', list: 'Список специалистов', add: 'Добавить специалиста', icon: 'people' },
  interviews: { label: 'Собеседования', title: 'Собеседования', subtitle: 'Назначения, время встреч и ответственные специалисты.', list: 'Расписание собеседований', add: 'Назначить собеседование', icon: 'calendar' },
  skills: { label: 'Навыки', title: 'Справочник навыков', subtitle: 'Навыки команды и требования к соискателям.', list: 'Все навыки', add: 'Добавить навык', icon: 'layers' },
} as const
type View = keyof typeof sections
const tabs = Object.keys(sections) as View[]
const fromHash = (): View => tabs.find((tab) => `#${tab}` === window.location.hash) ?? 'specialists'
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition-colors'
const primary = `${button} bg-rust text-white hover:bg-crimson`
const secondary = `${button} border border-line bg-white text-ink hover:bg-paper`
const control = 'min-h-11 w-full rounded-md border border-line bg-white px-3 py-2 text-sm text-ink'
const iconButton = 'inline-flex size-11 items-center justify-center rounded-md text-muted hover:bg-paper hover:text-rust'
const cell = 'px-4 py-3 align-middle lg:px-5'
const colHead = `${cell} hidden bg-paper text-left text-sm font-semibold text-muted md:table-cell`
const row = 'grid gap-1 border-b border-line px-3 py-3 last:border-0 md:table-row md:p-0'
const td = 'px-2 py-1 md:px-4 md:py-4 lg:px-5'
const norm = (text: string) => text.toLocaleLowerCase('ru')
const initial = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
const colors = ['bg-[#f7d4db] text-[#841c37]', 'bg-[#f4dce6] text-[#792747]', 'bg-[#f6dbdb] text-[#862a32]', 'bg-[#f3d4e0] text-[#77223f]', 'bg-[#f9e3e7] text-[#782039]']
type Editor = { kind: View; person?: Specialist; interview?: Interview; assigned?: string; transfer?: boolean; remove?: boolean }

function PlanArt() {
  return <svg aria-hidden="true" viewBox="0 0 360 175" className="hidden h-full w-full max-w-[350px] self-end justify-self-end text-[#ffd9e1] md:block" fill="none">
    <defs><pattern id="dots" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#d66e85" /></pattern></defs>
    <path d="M70 5h284v162H70z" fill="url(#dots)" />
    <g stroke="#d66e85" strokeWidth="1"><path d="M50 39h274v111H50z" fill="#9d1d38" /><path d="M50 65h274M50 92h274m-274 28h274M100 65v85m56-85v85m56-85v85m56-85v85" /><path d="M63 52h44m170 0h12m9 0h12" strokeWidth="2" /></g>
    <rect x="68" y="74" width="82" height="10" rx="2" fill="#e6889f" /><rect x="127" y="102" width="114" height="10" rx="2" fill="#ffe5eb" /><rect x="222" y="129" width="80" height="10" rx="2" fill="#e6889f" />
    <path d="M212 27v131" stroke="currentColor" strokeDasharray="3 4" /><circle cx="212" cy="27" r="4" fill="currentColor" />
    <path d="M35 33h14m-7-7v14m283 117h14m-7-7v14" stroke="currentColor" />
  </svg>
}

function Chips({ ids, data }: { ids: number[]; data: Data }) {
  return <div className="flex flex-wrap gap-1.5">{ids.map((id) => <span key={id} className="rounded-sm bg-paper px-2 py-1 text-sm text-muted">{data.skills.find((skill) => skill.id === id)?.name ?? id}</span>)}</div>
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid min-w-0 gap-1.5 text-sm font-semibold">{label}{children}</label>
}

function Modal({ editor, data, close, save }: { editor: Editor; data: Data; close: () => void; save: (form: FormData) => Promise<void> }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const dialog = ref.current
    dialog?.showModal()
    return () => { dialog?.close(); opener?.focus() }
  }, [])
  const { person, interview, kind, remove, transfer } = editor
  const title = remove ? (person ? 'Удалить специалиста?' : 'Удалить собеседование?') : transfer ? 'Переназначить собеседование' : person ? 'Редактировать специалиста' : interview ? 'Редактировать собеседование' : sections[kind].add
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setPending(true)
    try { await save(new FormData(event.currentTarget)); close() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось сохранить изменения.') }
    finally { setPending(false) }
  }
  return <dialog ref={ref} aria-labelledby="editor-title" onCancel={(event) => { event.preventDefault(); if (!pending) close() }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg rounded-lg border border-line bg-white p-0 text-ink shadow-xl backdrop:bg-ink/50">
    <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
      <h2 id="editor-title" className="text-xl font-bold">{title}</h2>
      <button type="button" className={iconButton} aria-label="Закрыть" onClick={close} disabled={pending}><Icon name="close" /></button>
    </div>
    <form onSubmit={submit}>
      <div className="grid gap-4 p-5">
        {remove ? <p>Запись «{person?.fullName ?? interview?.applicantName}» будет удалена. Это действие нельзя отменить.</p> : <>
          {kind === 'skills' && <Field label="Название навыка"><input className={control} name="name" maxLength={60} required placeholder="Например, Redis" /></Field>}
          {kind === 'specialists' && <>
            <Field label="ФИО специалиста"><input className={`${control} read-only:bg-paper`} name="fullName" defaultValue={person?.fullName} maxLength={120} readOnly={!!person} required /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Доступен с"><input className={control} name="availableFrom" type="time" defaultValue={person?.availableFrom ?? '09:00'} required /></Field>
              <Field label="Доступен до"><input className={control} name="availableTo" type="time" defaultValue={person?.availableTo ?? '18:00'} required /></Field>
            </div>
          </>}
          {kind === 'interviews' && <>
            {interview && <p className="font-mono text-sm text-muted">{interview.id}{transfer && ` · ${interview.applicantName}`}</p>}
            {!transfer && <>
              <Field label="ФИО соискателя"><input className={control} name="applicantName" maxLength={120} defaultValue={interview?.applicantName} required /></Field>
              <Field label="Время начала"><input className={control} name="time" type="time" defaultValue={interview?.time ?? '10:00'} required /></Field>
            </>}
            <Field label={transfer ? 'Новый специалист' : 'Специалист'}><select className={control} name="specialistId" defaultValue={transfer ? '' : editor.assigned ?? interview?.specialistId ?? ''} required>
              <option value="" disabled>Выберите специалиста</option>
              {data.specialists.filter((item) => !transfer || item.id !== interview?.specialistId).map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.availableFrom}–{item.availableTo}</option>)}
            </select></Field>
            <p className="border-l-2 border-rust bg-paper p-3 text-sm text-muted">Интервью длится {data.durationMinutes} мин. Специалист должен быть свободен и покрывать не менее 80% навыков соискателя.</p>
          </>}
          {kind !== 'skills' && !transfer && <fieldset className="min-w-0 rounded-md border border-line p-3">
            <legend className="px-1 text-sm font-semibold">Навыки {kind === 'interviews' ? 'соискателя' : 'специалиста'}</legend>
            {data.skills.length ? <div className="grid max-h-44 grid-cols-2 overflow-y-auto">{data.skills.map((skill) => <label key={skill.id} className="flex min-h-11 items-center gap-2 px-1 text-sm"><input type="checkbox" className="size-4 shrink-0 accent-rust" name="skillIds" value={skill.id} defaultChecked={(person ?? interview)?.skillIds.includes(skill.id)} /><span className="break-words">{skill.name}</span></label>)}</div> : <p className="text-sm text-muted">Сначала добавьте навык в справочник.</p>}
          </fieldset>}
        </>}
        {error && <p role="alert" className="rounded bg-blush p-3 text-sm font-semibold text-crimson">{error}</p>}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-paper px-5 py-4">
        <button type="button" className={secondary} disabled={pending} onClick={close}>Отмена</button>
        <button className={primary} disabled={pending}>{pending ? 'Сохраняем…' : remove ? 'Удалить' : transfer ? 'Переназначить' : 'Сохранить'}</button>
      </div>
    </form>
  </dialog>
}

export default function App() {
  const [view, setView] = useState<View>(fromHash)
  const [data, setData] = useState(demo)
  const [mode, setMode] = useState<'demo' | 'live' | 'error' | 'checking'>('checking')
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [notice, setNotice] = useState('')
  const [date, setDate] = useState(() => new Date())
  async function refresh() {
    try {
      const result = await load()
      if (result) setData(result)
      setMode(result ? 'live' : 'demo')
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Не удалось загрузить данные.')
      setMode('error')
    }
  }
  useEffect(() => {
    void refresh()
    function navigate() { setView(fromHash()); setSearch(''); setFilter('all'); setExpanded(null) }
    window.addEventListener('hashchange', navigate)
    const clock = window.setInterval(() => setDate(new Date()), 60_000)
    return () => { window.removeEventListener('hashchange', navigate); window.clearInterval(clock) }
  }, [])

  const current = sections[view]
  const q = norm(search.trim())
  const hasText = (name: string, ids: number[]) => norm(`${name} ${ids.map((id) => data.skills.find((s) => s.id === id)?.name ?? '').join(' ')}`).includes(q)
  const byPerson = (id: string) => data.interviews.filter((item) => item.specialistId === id)
  const people = data.specialists.filter((person) => hasText(person.fullName, person.skillIds) && (filter === 'all' || Boolean(byPerson(person.id).length) === (filter === 'busy')))
  const interviews = data.interviews.filter((item) => hasText(`${item.applicantName} ${item.id} ${data.specialists.find((person) => person.id === item.specialistId)?.fullName ?? ''}`, item.skillIds) && (filter === 'all' || filter === item.specialistId)).sort((a, b) => a.time.localeCompare(b.time))
  const skills = data.skills.filter((item) => norm(item.name).includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  const count = view === 'specialists' ? people.length : view === 'interviews' ? interviews.length : skills.length
  const dateLabel = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(date)

  async function save(form: FormData) {
    if (!editor || mode === 'checking' || mode === 'error') throw new Error('Данные ещё не готовы. Повторите попытку после загрузки.')
    const { kind, person, interview, transfer, remove } = editor
    const id = person?.id ?? interview?.id
    const values = Object.fromEntries([...form.entries()].map(([key, value]) => [key, String(value).trim()]))
    const skillIds = form.getAll('skillIds').map(Number)
    if (!remove && !transfer && kind !== 'skills' && !skillIds.length) throw new Error('Выберите хотя бы один навык.')
    delete values.skillIds
    if (person) delete values.fullName
    const payload = { ...values, ...(!transfer && !remove && kind !== 'skills' ? { skillIds } : {}) }
    if (mode === 'live') {
      await request(`/api/${kind}${id ? `/${encodeURIComponent(id)}` : ''}${transfer ? '/assignment' : ''}`, remove ? 'DELETE' : id ? 'PATCH' : 'POST', remove ? undefined : payload)
      await refresh()
    } else {
      setData(updateDemo(data, kind, id, !!remove, payload))
    }
    setNotice(remove ? 'Запись удалена.' : transfer ? 'Специалист изменён.' : 'Изменения сохранены.')
  }

  return <div className="min-h-screen">
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 sm:px-8 lg:px-12">
        <a href="#specialists" className="my-2 inline-flex min-h-11 items-center gap-2.5" aria-label="FindHead — специалисты"><span className="grid size-9 place-items-center rounded bg-rust text-white"><Icon name="mark" size={23} /></span><span className="text-[25px] leading-none font-extrabold tracking-[-0.065em]">FindHead<span className="text-rust">.</span></span></a>
        <nav aria-label="Разделы" className="order-last flex w-full flex-wrap gap-x-4 sm:gap-x-6 lg:order-0 lg:w-auto">
          {tabs.map((key) => <a key={key} href={`#${key}`} aria-current={view === key ? 'page' : undefined} className={`flex min-h-11 items-center gap-2 border-b-2 px-1 py-2 text-sm font-semibold lg:min-h-[72px] ${view === key ? 'border-rust text-rust' : 'border-transparent text-muted hover:text-ink'}`}><Icon name={sections[key].icon} size={17} />{sections[key].label}</a>)}
        </nav>
      </div>
    </header>

    <main className="mx-auto max-w-[1440px] px-4 pt-6 pb-5 sm:px-8 lg:px-12 lg:pt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <p>Рабочая область <span className="px-1.5" aria-hidden="true">/</span> <strong className="font-semibold text-ink">{current.label}</strong></p>
        <time className="flex items-center gap-2 capitalize" dateTime={`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`}><Icon name="calendar" size={16} />{dateLabel}</time>
      </div>
      <section className="grid items-center gap-3 overflow-hidden rounded-lg border border-crimson bg-crimson px-5 py-5 text-white sm:px-8 md:grid-cols-[minmax(0,1fr)_30%] lg:px-9 lg:py-6">
        <div>
          <p className="mb-2 flex items-center gap-2 font-mono text-xs font-semibold tracking-[.12em] text-blush"><span className="h-px w-5 bg-current" /> РАЗДЕЛ 0{tabs.indexOf(view) + 1}</p>
          <h1 className="font-editorial text-[clamp(2.3rem,5vw,4rem)] leading-[1.02] tracking-[-.06em]">{current.title}</h1>
          <p className="mt-3 text-base text-blush">{current.subtitle}</p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button type="button" className={`${button} bg-white text-crimson hover:bg-blush focus-visible:outline-white`} onClick={() => setEditor({ kind: view })}><Icon name="plus" />{current.add}</button>
            {view === 'specialists' && <button type="button" className={`${button} border border-[#e6889f] text-white hover:bg-rust`} onClick={() => setEditor({ kind: 'interviews' })}><Icon name="calendar" size={16} />Назначить собеседование</button>}
          </div>
        </div>
        <PlanArt />
      </section>

      {mode === 'error' ? <div role="alert" className="my-6 flex flex-wrap items-center gap-3 border border-line p-4"><p>{loadError}</p><button className={secondary} onClick={() => { setMode('checking'); void refresh() }}>Повторить загрузку</button></div> : <>
        <dl className="my-5 grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface md:grid-cols-4">
          {([
            ['Специалисты', data.specialists.length, 'people'],
            ['Собеседования', data.interviews.length, 'calendar'],
            ['Навыки в справочнике', data.skills.length, 'layers'],
            ['Длительность встречи', `${data.durationMinutes} мин`, 'clock'],
          ] as const).map(([label, value, icon], index) => <div key={label} className={`flex min-w-0 flex-col gap-1 px-3 py-3 sm:px-5 ${index % 2 ? 'border-l border-line' : ''} ${index >= 2 ? 'border-t border-line md:border-t-0' : ''} ${index === 2 ? 'md:border-l' : ''}`}>
            <dt className="flex items-center gap-2 text-sm font-medium text-muted"><span className="text-rust"><Icon name={icon} size={16} /></span>{label}</dt>
            <dd className="text-[27px] leading-tight font-bold tracking-tight tabular-nums">{value}</dd>
          </div>)}
        </dl>

        <section aria-labelledby="records-title" className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5 lg:px-5">
            <div className="flex flex-wrap items-center gap-2.5"><h2 id="records-title" className="text-xl font-bold tracking-tight">{current.list}</h2><span className="rounded bg-blush px-2 py-0.5 font-mono text-xs font-semibold text-crimson">{count}</span></div>
            <div className="flex w-full flex-wrap gap-2 md:w-auto">
              <label className="relative min-w-0 flex-1 md:w-56 md:flex-none"><span className="pointer-events-none absolute top-3.5 left-3 text-muted"><Icon name="search" size={16} /></span><input aria-label="Поиск по списку" type="search" className={`${control} pl-9`} placeholder={view === 'specialists' ? 'Имя или навык' : view === 'interviews' ? 'Поиск собеседований' : 'Название навыка'} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
              {view !== 'skills' && <select aria-label={view === 'specialists' ? 'Фильтр по загрузке' : 'Фильтр по специалисту'} className={`${control} max-w-full sm:w-auto`} value={filter} onChange={(event) => setFilter(event.target.value)}>
                <option value="all">{view === 'specialists' ? 'Любая загрузка' : 'Все специалисты'}</option>
                {view === 'specialists' ? <><option value="busy">Есть интервью</option><option value="free">Без интервью</option></> : data.specialists.map((person) => <option value={person.id} key={person.id}>{person.fullName}</option>)}
              </select>}
            </div>
          </div>

          {!count ? <div className="px-5 py-12 text-center"><p className="font-semibold">{search || filter !== 'all' ? 'Ничего не найдено' : 'Записей пока нет'}</p><button type="button" className={`${secondary} mt-3`} onClick={() => { if (search || filter !== 'all') { setSearch(''); setFilter('all') } else setEditor({ kind: view }) }}>{search || filter !== 'all' ? 'Сбросить фильтры' : current.add}</button></div>
          : view === 'skills' ? <ul className="grid sm:grid-cols-2 lg:grid-cols-3">{skills.map((skill) => <li key={skill.id} className="flex min-w-0 items-center justify-between gap-2 border-b border-line px-5 py-3 text-sm"><span className="min-w-0 font-semibold break-words">{skill.name}</span><span className="shrink-0 text-muted">{data.specialists.filter((person) => person.skillIds.includes(skill.id)).length} в команде</span></li>)}</ul>
          : <table className="block w-full text-sm md:table">
            <thead className="sr-only md:not-sr-only"><tr>{(view === 'specialists' ? ['Специалист', 'Компетенции', 'Доступность', 'Интервью', 'Действия'] : ['Соискатель', 'Навыки', 'Время', 'Специалист', 'Действия']).map((title) => <th className={colHead} key={title} scope="col">{title}</th>)}</tr></thead>
            {view === 'specialists' ? people.map((person) => {
              const assigned = byPerson(person.id)
              const open = expanded === person.id
              const color = colors[data.specialists.indexOf(person) % colors.length]
              return <tbody key={person.id} className="block border-b border-line last:border-0 md:table-row-group">
                <tr className={row}>
                  <td className={td}><div className="flex items-center gap-3"><span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded text-sm font-bold ${color}`}>{initial(person.fullName)}</span><span className="font-bold break-words">{person.fullName}</span></div></td>
                  <td className={td}><Chips ids={person.skillIds} data={data} /></td>
                  <td className={td}><span className="inline-flex items-center gap-1.5 whitespace-nowrap text-muted"><Icon name="clock" size={15} />{person.availableFrom}–{person.availableTo}</span></td>
                  <td className={td}><button type="button" aria-expanded={open} aria-label={`Интервью: ${assigned.length}, ${person.fullName}`} className={`${button} bg-blush px-3 text-crimson hover:bg-blush-hover`} onClick={() => setExpanded(open ? null : person.id)}>{assigned.length}<Icon name="down" size={14} /></button></td>
                  <td className={td}><div className="flex"><button className={iconButton} aria-label={`Редактировать: ${person.fullName}`} onClick={() => setEditor({ kind: view, person })}><Icon name="edit" size={17} /></button><button className={iconButton} aria-label={`Удалить: ${person.fullName}`} onClick={() => setEditor({ kind: view, person, remove: true })}><Icon name="trash" size={17} /></button></div></td>
                </tr>
                {open && <tr className="block bg-paper md:table-row"><td colSpan={5} className="block px-5 py-3 md:table-cell"><div className="flex flex-wrap items-center justify-between gap-2"><div>{assigned.length ? <ul className="grid gap-1">{assigned.map((item) => <li key={item.id}><span className="mr-2 font-mono">{item.time}–{item.endTime}</span>{item.applicantName}</li>)}</ul> : <span className="text-muted">Нет назначенных собеседований.</span>}</div><button className={secondary} onClick={() => setEditor({ kind: 'interviews', assigned: person.id })}><Icon name="plus" size={15} />Назначить</button></div></td></tr>}
              </tbody>
            }) : <tbody className="block md:table-row-group">{interviews.map((interview) => <tr key={interview.id} className={row}>
              <td className={td}><p className="font-bold">{interview.applicantName}</p><p className="mt-1 font-mono text-xs text-muted">{interview.id}</p></td>
              <td className={td}><Chips ids={interview.skillIds} data={data} /></td>
              <td className={`${td} whitespace-nowrap tabular-nums`}>{interview.time}–{interview.endTime}</td>
              <td className={td}>{data.specialists.find((person) => person.id === interview.specialistId)?.fullName ?? 'Не назначен'}</td>
              <td className={td}><div className="flex">{([
                ['edit', 'Редактировать', {}], ['swap', 'Переназначить', { transfer: true }], ['trash', 'Удалить', { remove: true }],
              ] as const).map(([icon, label, options]) => <button key={icon} className={iconButton} aria-label={`${label}: ${interview.applicantName}`} onClick={() => setEditor({ kind: view, interview, ...options })}><Icon name={icon} size={17} /></button>)}</div></td>
            </tr>)}</tbody>}
          </table>}
          <div className="border-t border-line px-5 py-3 text-sm text-muted">Показано: <strong className="text-ink">{count}</strong> из {data[view].length}</div>
        </section>
      </>}
    </main>
    <div role="status" className={notice ? 'fixed right-4 bottom-4 z-10 flex items-center gap-2 rounded border border-line bg-white px-3 text-sm font-semibold shadow-md' : 'sr-only'}>{notice}{notice && <button className={iconButton} aria-label="Закрыть уведомление" onClick={() => setNotice('')}><Icon name="close" size={16} /></button>}</div>
    {editor && <Modal editor={editor} data={data} close={() => setEditor(null)} save={save} />}
  </div>
}
