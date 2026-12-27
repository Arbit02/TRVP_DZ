export type Skill = { id: number; name: string }
export type Specialist = { id: string; fullName: string; availableFrom: string; availableTo: string; skillIds: number[] }
export type Interview = { id: string; applicantName: string; specialistId: string; time: string; endTime: string; skillIds: number[] }
export type Data = { specialists: Specialist[]; interviews: Interview[]; skills: Skill[]; durationMinutes: number }
type Payload = Record<string, string | number[]>

const names = ['JavaScript', 'TypeScript', 'React', 'Node.js', 'Python', 'Django', 'Java', 'Spring', 'C#', '.NET', 'SQL', 'PostgreSQL', 'MySQL', 'MongoDB', 'Docker', 'Kubernetes', 'REST API', 'Тестирование', 'Автоматизация QA', 'Git', 'HTML', 'CSS', 'Linux', 'Go']
export const demo: Data = {
  durationMinutes: 60,
  skills: names.map((name, index) => ({ id: index + 1, name })),
  specialists: [
    { id: 'sp_demo_1', fullName: 'Алексей Смирнов', availableFrom: '09:00', availableTo: '18:00', skillIds: [1, 2, 3, 4, 17, 20] },
    { id: 'sp_demo_3', fullName: 'Дмитрий Орлов', availableFrom: '09:30', availableTo: '17:30', skillIds: [7, 8, 11, 15, 16, 20] },
    { id: 'sp_demo_4', fullName: 'Екатерина Морозова', availableFrom: '11:00', availableTo: '20:00', skillIds: [18, 19, 5, 11, 17, 20] },
    { id: 'sp_demo_5', fullName: 'Илья Ковалёв', availableFrom: '08:30', availableTo: '17:30', skillIds: [9, 10, 11, 12, 15, 20] },
    { id: 'sp_demo_2', fullName: 'Мария Волкова', availableFrom: '10:00', availableTo: '19:00', skillIds: [5, 6, 11, 12, 15, 17] },
  ],
  interviews: [
    { id: 'INT-DEMO-001', applicantName: 'Анна Белова', specialistId: 'sp_demo_1', time: '10:00', endTime: '11:00', skillIds: [1, 3, 17] },
    { id: 'INT-DEMO-003', applicantName: 'Ольга Павлова', specialistId: 'sp_demo_4', time: '11:00', endTime: '12:00', skillIds: [18, 5, 17] },
    { id: 'INT-DEMO-002', applicantName: 'Максим Соколов', specialistId: 'sp_demo_2', time: '13:00', endTime: '14:00', skillIds: [5, 11, 12] },
  ],
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Сервер вернул некорректный ответ.')
  const body = await response.json()
  if (!response.ok) throw new Error(body.error ?? `Ошибка сервера (${response.status}).`)
  return body as T
}

export async function request<T = unknown>(path: string, method = 'GET', payload?: Payload): Promise<T> {
  return readJson<T>(await fetch(path, {
    method,
    headers: payload ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
  }))
}

export async function load(): Promise<Data | null> {
  const response = await fetch('/api/health', { cache: 'no-store' })
  const format = response.headers.get('content-type') ?? ''
  // Static previews have no API route; a real API error must not switch edits to demo mode.
  if (!format.includes('application/json') && (response.status === 404 || (response.ok && format.includes('text/html')))) return null
  const { durationMinutes } = await readJson<{ durationMinutes: number }>(response)
  const [specialists, interviews, skills] = await Promise.all([
    request<{ specialists: Specialist[] }>('/api/specialists'),
    request<{ interviews: Interview[] }>('/api/interviews'),
    request<{ skills: Skill[] }>('/api/skills'),
  ])
  return { ...specialists, ...interviews, ...skills, durationMinutes }
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
function checkAssignment(data: Data, item: Interview, person: Specialist) {
  const start = minutes(item.time)
  const end = start + data.durationMinutes
  if (start < minutes(person.availableFrom) || end > minutes(person.availableTo)) {
    throw new Error(`Интервью не помещается в рабочие часы: ${person.availableFrom}–${person.availableTo}.`)
  }
  const matched = item.skillIds.filter((id) => person.skillIds.includes(id)).length
  if (matched * 5 < item.skillIds.length * 4) throw new Error(`Совпадает ${matched} из ${item.skillIds.length} навыков. Требуется не менее 80%.`)
  const conflict = data.interviews.find((other) => other.specialistId === person.id && other.id !== item.id && start < minutes(other.time) + data.durationMinutes && minutes(other.time) < end)
  if (conflict) throw new Error(`В это время уже назначено интервью: ${conflict.applicantName}, ${conflict.time}–${conflict.endTime}.`)
}

export function updateDemo(data: Data, kind: 'specialists' | 'interviews' | 'skills', id: string | undefined, remove: boolean, payload: Payload): Data {
  if (kind === 'skills') {
    const name = String(payload.name ?? '').trim()
    if (!name) throw new Error('Введите название навыка.')
    if (data.skills.some((skill) => skill.name.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru'))) throw new Error('Такой навык уже есть в справочнике.')
    return { ...data, skills: [...data.skills, { id: Math.max(0, ...data.skills.map((skill) => skill.id)) + 1, name }] }
  }
  if (kind === 'specialists') {
    if (remove) {
      if (data.interviews.some((item) => item.specialistId === id)) throw new Error('Сначала удалите или переназначьте собеседования этого специалиста.')
      return { ...data, specialists: data.specialists.filter((person) => person.id !== id) }
    }
    const previous = data.specialists.find((person) => person.id === id)
    const person = { id: previous?.id ?? crypto.randomUUID(), fullName: previous?.fullName ?? String(payload.fullName), availableFrom: String(payload.availableFrom), availableTo: String(payload.availableTo), skillIds: payload.skillIds as number[] }
    if (!person.fullName) throw new Error('Введите ФИО специалиста.')
    if (minutes(person.availableFrom) >= minutes(person.availableTo)) throw new Error('Окончание рабочего интервала должно быть позже начала.')
    for (const item of data.interviews.filter((interview) => interview.specialistId === person.id)) checkAssignment(data, item, person)
    return { ...data, specialists: previous ? data.specialists.map((item) => item.id === id ? person : item) : [...data.specialists, person] }
  }
  if (remove) return { ...data, interviews: data.interviews.filter((item) => item.id !== id) }
  const previous = data.interviews.find((interview) => interview.id === id)
  const person = data.specialists.find((specialist) => specialist.id === payload.specialistId)
  if (!person) throw new Error('Выберите специалиста.')
  const applicantName = String(payload.applicantName ?? previous?.applicantName ?? '')
  if (!applicantName) throw new Error('Введите ФИО соискателя.')
  const time = String(payload.time ?? previous?.time ?? '')
  const skillIds = (payload.skillIds as number[] | undefined) ?? previous?.skillIds ?? []
  const interview = { id: previous?.id ?? `INT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, applicantName, time, endTime: hhmm(minutes(time) + data.durationMinutes), specialistId: person.id, skillIds }
  checkAssignment(data, interview, person)
  return { ...data, interviews: previous ? data.interviews.map((item) => item.id === id ? interview : item) : [...data.interviews, interview] }
}
