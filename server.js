import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC_DIR = resolve(ROOT_DIR, 'public');
const DATA_DIR = resolve(ROOT_DIR, 'data');
mkdirSync(DATA_DIR, { recursive: true });

const configuredDuration = Number.parseInt(process.env.INTERVIEW_DURATION_MINUTES ?? '60', 10);
if (!Number.isInteger(configuredDuration) || configuredDuration <= 0 || configuredDuration > 720) {
  throw new Error('INTERVIEW_DURATION_MINUTES должен быть целым числом от 1 до 720.');
}
const INTERVIEW_DURATION_MINUTES = configuredDuration;
const DB_PATH = process.env.DB_PATH
  ? resolve(ROOT_DIR, process.env.DB_PATH)
  : resolve(DATA_DIR, 'recruitment.sqlite');
mkdirSync(resolve(DB_PATH, '..'), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS skills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE
  );

  CREATE TABLE IF NOT EXISTS specialists (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    available_from TEXT NOT NULL,
    available_to TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS specialist_skills (
    specialist_id TEXT NOT NULL REFERENCES specialists(id) ON DELETE CASCADE,
    skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE RESTRICT,
    PRIMARY KEY (specialist_id, skill_id)
  );

  CREATE TABLE IF NOT EXISTS interviews (
    id TEXT PRIMARY KEY,
    applicant_name TEXT NOT NULL,
    time TEXT NOT NULL,
    specialist_id TEXT NOT NULL REFERENCES specialists(id) ON DELETE RESTRICT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS interview_skills (
    interview_id TEXT NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
    skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE RESTRICT,
    PRIMARY KEY (interview_id, skill_id)
  );

  CREATE INDEX IF NOT EXISTS idx_interviews_specialist_time
    ON interviews(specialist_id, time);
`);

class ApiError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function inTransaction(callback) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = callback();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function toMinutes(value) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new ApiError(400, 'Укажите корректное время в формате ЧЧ:ММ.');
  }
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function fromMinutes(value) {
  const hours = Math.floor(value / 60).toString().padStart(2, '0');
  const minutes = (value % 60).toString().padStart(2, '0');
  return `${hours}:${minutes}`;
}

function addDuration(time, duration = INTERVIEW_DURATION_MINUTES) {
  return fromMinutes(toMinutes(time) + duration);
}

function validateAvailability(from, to) {
  const start = toMinutes(from);
  const end = toMinutes(to);
  if (start >= end) {
    throw new ApiError(400, 'Время окончания доступности должно быть позже времени начала.');
  }
}

function assertObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(400, 'Тело запроса должно быть JSON-объектом.');
  }
  return value;
}

function cleanName(value, label) {
  if (typeof value !== 'string') throw new ApiError(400, `${label}: укажите текстовое значение.`);
  const result = value.trim().replace(/\s+/g, ' ');
  if (!result) throw new ApiError(400, `${label}: поле не может быть пустым.`);
  if (result.length > 120) throw new ApiError(400, `${label}: максимум 120 символов.`);
  return result;
}

function normaliseSkillIds(value) {
  if (!Array.isArray(value)) throw new ApiError(400, 'Навыки должны быть переданы списком.');
  const ids = [...new Set(value.map((id) => Number(id)))];
  if (!ids.length) throw new ApiError(400, 'Выберите хотя бы один навык.');
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new ApiError(400, 'В списке навыков обнаружен некорректный идентификатор.');
  }
  const placeholders = ids.map(() => '?').join(', ');
  const row = db.prepare(`SELECT COUNT(*) AS amount FROM skills WHERE id IN (${placeholders})`).get(...ids);
  if (row.amount !== ids.length) throw new ApiError(400, 'Один или несколько выбранных навыков не существуют.');
  return ids;
}

function getSkillIdsFor(table, idColumn, id) {
  const rows = db.prepare(`SELECT skill_id FROM ${table} WHERE ${idColumn} = ?`).all(id);
  return rows.map((row) => row.skill_id);
}

function getSkillObjectsFor(table, idColumn, id) {
  return db.prepare(`
    SELECT sk.id, sk.name
    FROM ${table} link
    JOIN skills sk ON sk.id = link.skill_id
    WHERE link.${idColumn} = ?
    ORDER BY sk.name COLLATE NOCASE
  `).all(id).map((row) => ({ id: row.id, name: row.name }));
}

function skillsMatch(specialistSkillIds, applicantSkillIds) {
  const specialistSet = new Set(specialistSkillIds);
  const matched = applicantSkillIds.filter((id) => specialistSet.has(id)).length;
  const percent = Math.round((matched / applicantSkillIds.length) * 100);
  return { matched, total: applicantSkillIds.length, percent, eligible: matched * 100 >= applicantSkillIds.length * 80 };
}

function validateAssignment({ specialistId, time, skillIds }, ignoredInterviewId = null) {
  if (typeof specialistId !== 'string' || !specialistId.trim()) {
    throw new ApiError(400, 'Выберите специалиста для проведения собеседования.');
  }
  const specialist = db.prepare(`
    SELECT id, full_name, available_from, available_to
    FROM specialists WHERE id = ?
  `).get(specialistId);
  if (!specialist) throw new ApiError(404, 'Выбранный специалист не найден.');

  const start = toMinutes(time);
  const end = start + INTERVIEW_DURATION_MINUTES;
  if (end > 24 * 60) {
    throw new ApiError(409, `Собеседование заканчивается за пределами суток. Длительность — ${INTERVIEW_DURATION_MINUTES} мин.`);
  }

  const availableStart = toMinutes(specialist.available_from);
  const availableEnd = toMinutes(specialist.available_to);
  if (start < availableStart || end > availableEnd) {
    throw new ApiError(409,
      `Специалист ${specialist.full_name} недоступен в это время. Его рабочий интервал: ${specialist.available_from}–${specialist.available_to}, собеседование: ${time}–${fromMinutes(end)}.`,
      { reason: 'outside_availability', specialistId: specialist.id });
  }

  const specialistSkillIds = getSkillIdsFor('specialist_skills', 'specialist_id', specialistId);
  const match = skillsMatch(specialistSkillIds, skillIds);
  if (!match.eligible) {
    throw new ApiError(409,
      `Недостаточно совпадений навыков: ${match.matched} из ${match.total} (${match.percent}%). Требуется не менее 80%.`,
      { reason: 'skills_mismatch', ...match });
  }

  const scheduled = db.prepare(`
    SELECT id, applicant_name, time
    FROM interviews
    WHERE specialist_id = ? AND id <> ?
  `).all(specialistId, ignoredInterviewId ?? '');
  const overlap = scheduled.find((item) => {
    const existingStart = toMinutes(item.time);
    const existingEnd = existingStart + INTERVIEW_DURATION_MINUTES;
    return start < existingEnd && existingStart < end;
  });
  if (overlap) {
    throw new ApiError(409,
      `Время пересекается с собеседованием «${overlap.applicant_name}» (${overlap.time}–${fromMinutes(toMinutes(overlap.time) + INTERVIEW_DURATION_MINUTES)}). Выберите другое время или другого специалиста.`,
      { reason: 'time_overlap', conflictingInterviewId: overlap.id });
  }

  return { specialist, endTime: fromMinutes(end), match };
}

function getInterview(id) {
  const row = db.prepare(`
    SELECT i.id, i.applicant_name, i.time, i.specialist_id, s.full_name AS specialist_name
    FROM interviews i
    JOIN specialists s ON s.id = i.specialist_id
    WHERE i.id = ?
  `).get(id);
  if (!row) return null;
  return {
    id: row.id,
    applicantName: row.applicant_name,
    time: row.time,
    endTime: addDuration(row.time),
    specialistId: row.specialist_id,
    specialistName: row.specialist_name,
    skills: getSkillObjectsFor('interview_skills', 'interview_id', id),
    skillIds: getSkillIdsFor('interview_skills', 'interview_id', id)
  };
}

function getSpecialist(id) {
  const row = db.prepare(`
    SELECT id, full_name, available_from, available_to
    FROM specialists WHERE id = ?
  `).get(id);
  if (!row) return null;
  const interviews = db.prepare(`
    SELECT id FROM interviews WHERE specialist_id = ?
    ORDER BY time, applicant_name COLLATE NOCASE
  `).all(id).map((item) => getInterview(item.id));
  return {
    id: row.id,
    fullName: row.full_name,
    availableFrom: row.available_from,
    availableTo: row.available_to,
    skills: getSkillObjectsFor('specialist_skills', 'specialist_id', id),
    skillIds: getSkillIdsFor('specialist_skills', 'specialist_id', id),
    interviews
  };
}

function listSpecialists() {
  return db.prepare('SELECT id FROM specialists ORDER BY full_name COLLATE NOCASE').all()
    .map((row) => getSpecialist(row.id));
}

function listInterviews(specialistId = null) {
  const rows = specialistId
    ? db.prepare('SELECT id FROM interviews WHERE specialist_id = ? ORDER BY time').all(specialistId)
    : db.prepare('SELECT id FROM interviews ORDER BY time, applicant_name COLLATE NOCASE').all();
  return rows.map((row) => getInterview(row.id));
}

function createSpecialist(input) {
  assertObject(input);
  const fullName = cleanName(input.fullName, 'ФИО специалиста');
  const availableFrom = input.availableFrom;
  const availableTo = input.availableTo;
  validateAvailability(availableFrom, availableTo);
  const skillIds = normaliseSkillIds(input.skillIds);
  const id = `sp_${randomUUID()}`;
  inTransaction(() => {
    db.prepare(`INSERT INTO specialists (id, full_name, available_from, available_to) VALUES (?, ?, ?, ?)`)
      .run(id, fullName, availableFrom, availableTo);
    const insertSkill = db.prepare('INSERT INTO specialist_skills (specialist_id, skill_id) VALUES (?, ?)');
    skillIds.forEach((skillId) => insertSkill.run(id, skillId));
  });
  return getSpecialist(id);
}

function updateSpecialist(id, input) {
  assertObject(input);
  const current = db.prepare('SELECT * FROM specialists WHERE id = ?').get(id);
  if (!current) throw new ApiError(404, 'Специалист не найден.');
  if (Object.hasOwn(input, 'fullName')) {
    throw new ApiError(400, 'ФИО специалиста является нередактируемым атрибутом.');
  }

  const availableFrom = input.availableFrom ?? current.available_from;
  const availableTo = input.availableTo ?? current.available_to;
  validateAvailability(availableFrom, availableTo);
  const skillIds = Object.hasOwn(input, 'skillIds')
    ? normaliseSkillIds(input.skillIds)
    : getSkillIdsFor('specialist_skills', 'specialist_id', id);
  if (!skillIds.length) throw new ApiError(400, 'У специалиста должен быть выбран хотя бы один навык.');

  const existingInterviews = listInterviews(id);
  const newStart = toMinutes(availableFrom);
  const newEnd = toMinutes(availableTo);
  for (const interview of existingInterviews) {
    const interviewStart = toMinutes(interview.time);
    const interviewEnd = interviewStart + INTERVIEW_DURATION_MINUTES;
    if (interviewStart < newStart || interviewEnd > newEnd) {
      throw new ApiError(409,
        `Нельзя изменить время доступности: собеседование ${interview.id} (${interview.time}–${interview.endTime}) окажется вне нового интервала.`,
        { reason: 'existing_interview_outside_availability', interviewId: interview.id });
    }
    const match = skillsMatch(skillIds, interview.skillIds);
    if (!match.eligible) {
      throw new ApiError(409,
        `Нельзя убрать выбранные навыки: после изменения специалист не сможет провести собеседование ${interview.id} (${match.matched} из ${match.total}, ${match.percent}%).`,
        { reason: 'existing_interview_skills_mismatch', interviewId: interview.id, ...match });
    }
  }

  inTransaction(() => {
    db.prepare('UPDATE specialists SET available_from = ?, available_to = ? WHERE id = ?')
      .run(availableFrom, availableTo, id);
    if (Object.hasOwn(input, 'skillIds')) {
      db.prepare('DELETE FROM specialist_skills WHERE specialist_id = ?').run(id);
      const insertSkill = db.prepare('INSERT INTO specialist_skills (specialist_id, skill_id) VALUES (?, ?)');
      skillIds.forEach((skillId) => insertSkill.run(id, skillId));
    }
  });
  return getSpecialist(id);
}

function removeSpecialist(id) {
  const specialist = db.prepare('SELECT full_name FROM specialists WHERE id = ?').get(id);
  if (!specialist) throw new ApiError(404, 'Специалист не найден.');
  const count = db.prepare('SELECT COUNT(*) AS amount FROM interviews WHERE specialist_id = ?').get(id).amount;
  if (count > 0) {
    throw new ApiError(409,
      `Нельзя удалить специалиста «${specialist.full_name}»: за ним закреплено собеседований: ${count}. Сначала удалите их или переназначьте другому специалисту.`,
      { reason: 'specialist_has_interviews', interviewCount: count });
  }
  db.prepare('DELETE FROM specialists WHERE id = ?').run(id);
}

function createInterview(input) {
  assertObject(input);
  const applicantName = cleanName(input.applicantName, 'ФИО соискателя');
  const skillIds = normaliseSkillIds(input.skillIds);
  const assignment = validateAssignment({ specialistId: input.specialistId, time: input.time, skillIds });
  const id = `INT-${new Date().getFullYear()}-${randomUUID().toUpperCase()}`;
  inTransaction(() => {
    db.prepare('INSERT INTO interviews (id, applicant_name, time, specialist_id) VALUES (?, ?, ?, ?)')
      .run(id, applicantName, input.time, input.specialistId);
    const insertSkill = db.prepare('INSERT INTO interview_skills (interview_id, skill_id) VALUES (?, ?)');
    skillIds.forEach((skillId) => insertSkill.run(id, skillId));
  });
  return { interview: getInterview(id), match: assignment.match };
}

function updateInterview(id, input) {
  assertObject(input);
  const current = getInterview(id);
  if (!current) throw new ApiError(404, 'Собеседование не найдено.');
  if (Object.hasOwn(input, 'id')) throw new ApiError(400, 'ID собеседования является нередактируемым атрибутом.');
  const applicantName = input.applicantName === undefined
    ? current.applicantName
    : cleanName(input.applicantName, 'ФИО соискателя');
  const time = input.time ?? current.time;
  const specialistId = input.specialistId ?? current.specialistId;
  const skillIds = Object.hasOwn(input, 'skillIds')
    ? normaliseSkillIds(input.skillIds)
    : current.skillIds;
  const assignment = validateAssignment({ specialistId, time, skillIds }, id);

  inTransaction(() => {
    db.prepare(`UPDATE interviews SET applicant_name = ?, time = ?, specialist_id = ? WHERE id = ?`)
      .run(applicantName, time, specialistId, id);
    if (Object.hasOwn(input, 'skillIds')) {
      db.prepare('DELETE FROM interview_skills WHERE interview_id = ?').run(id);
      const insertSkill = db.prepare('INSERT INTO interview_skills (interview_id, skill_id) VALUES (?, ?)');
      skillIds.forEach((skillId) => insertSkill.run(id, skillId));
    }
  });
  return { interview: getInterview(id), match: assignment.match };
}

function seedDatabase() {
  const initialSkills = [
    'JavaScript', 'TypeScript', 'React', 'Node.js', 'Python', 'Django', 'Java', 'Spring',
    'C#', '.NET', 'SQL', 'PostgreSQL', 'MySQL', 'MongoDB', 'Docker', 'Kubernetes',
    'REST API', 'Тестирование', 'Автоматизация QA', 'Git', 'HTML', 'CSS', 'Linux', 'Go'
  ];
  const insertSkill = db.prepare('INSERT OR IGNORE INTO skills (name) VALUES (?)');
  initialSkills.forEach((name) => insertSkill.run(name));

  const specialistCount = db.prepare('SELECT COUNT(*) AS amount FROM specialists').get().amount;
  if (specialistCount > 0) return;

  const skillIdByName = new Map(db.prepare('SELECT id, name FROM skills').all().map((item) => [item.name, item.id]));
  const demoSpecialists = [
    { id: 'sp_demo_1', name: 'Алексей Смирнов', from: '09:00', to: '18:00', skills: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'REST API', 'Git'] },
    { id: 'sp_demo_2', name: 'Мария Волкова', from: '10:00', to: '19:00', skills: ['Python', 'Django', 'SQL', 'PostgreSQL', 'Docker', 'REST API'] },
    { id: 'sp_demo_3', name: 'Дмитрий Орлов', from: '09:30', to: '17:30', skills: ['Java', 'Spring', 'SQL', 'Docker', 'Kubernetes', 'Git'] },
    { id: 'sp_demo_4', name: 'Екатерина Морозова', from: '11:00', to: '20:00', skills: ['Тестирование', 'Автоматизация QA', 'Python', 'SQL', 'REST API', 'Git'] },
    { id: 'sp_demo_5', name: 'Илья Ковалёв', from: '08:30', to: '17:30', skills: ['C#', '.NET', 'SQL', 'PostgreSQL', 'Docker', 'Git'] }
  ];
  const demoInterviews = [
    { id: 'INT-DEMO-001', name: 'Анна Белова', time: '10:00', specialistId: 'sp_demo_1', skills: ['JavaScript', 'React', 'REST API'] },
    { id: 'INT-DEMO-002', name: 'Максим Соколов', time: '13:00', specialistId: 'sp_demo_2', skills: ['Python', 'SQL', 'PostgreSQL'] },
    { id: 'INT-DEMO-003', name: 'Ольга Павлова', time: '11:00', specialistId: 'sp_demo_4', skills: ['Тестирование', 'Python', 'REST API'] }
  ];

  inTransaction(() => {
    const insertSpecialist = db.prepare(`
      INSERT INTO specialists (id, full_name, available_from, available_to) VALUES (?, ?, ?, ?)
    `);
    const insertSpecialistSkill = db.prepare('INSERT INTO specialist_skills (specialist_id, skill_id) VALUES (?, ?)');
    for (const person of demoSpecialists) {
      insertSpecialist.run(person.id, person.name, person.from, person.to);
      person.skills.forEach((name) => insertSpecialistSkill.run(person.id, skillIdByName.get(name)));
    }
    const insertInterview = db.prepare(`
      INSERT INTO interviews (id, applicant_name, time, specialist_id) VALUES (?, ?, ?, ?)
    `);
    const insertInterviewSkill = db.prepare('INSERT INTO interview_skills (interview_id, skill_id) VALUES (?, ?)');
    for (const interview of demoInterviews) {
      insertInterview.run(interview.id, interview.name, interview.time, interview.specialistId);
      interview.skills.forEach((name) => insertInterviewSkill.run(interview.id, skillIdByName.get(name)));
    }
  });
}
seedDatabase();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 100_000) throw new ApiError(413, 'Размер запроса превышает 100 КБ.');
  }
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new ApiError(400, 'Тело запроса должно содержать корректный JSON.');
  }
}

async function handleApi(request, response, url) {
  const pathname = url.pathname;
  const method = request.method;
  const segments = pathname.split('/').filter(Boolean).map(decodeURIComponent);

  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(response, 200, { status: 'ok', durationMinutes: INTERVIEW_DURATION_MINUTES });
  }
  if (pathname === '/api/skills' && method === 'GET') {
    const skills = db.prepare('SELECT id, name FROM skills ORDER BY name COLLATE NOCASE').all();
    return sendJson(response, 200, { skills });
  }
  if (pathname === '/api/skills' && method === 'POST') {
    const input = assertObject(await readJson(request));
    const name = cleanName(input.name, 'Название навыка');
    if (name.length > 60) throw new ApiError(400, 'Название навыка не должно превышать 60 символов.');
    try {
      const result = db.prepare('INSERT INTO skills (name) VALUES (?)').run(name);
      return sendJson(response, 201, { skill: { id: Number(result.lastInsertRowid), name } });
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) throw new ApiError(409, 'Такой навык уже существует.');
      throw error;
    }
  }

  if (pathname === '/api/specialists' && method === 'GET') {
    return sendJson(response, 200, { specialists: listSpecialists(), durationMinutes: INTERVIEW_DURATION_MINUTES });
  }
  if (pathname === '/api/specialists' && method === 'POST') {
    const created = createSpecialist(await readJson(request));
    return sendJson(response, 201, { specialist: created });
  }
  if (segments[1] === 'specialists' && segments.length === 3) {
    const id = segments[2];
    if (method === 'GET') {
      const specialist = getSpecialist(id);
      if (!specialist) throw new ApiError(404, 'Специалист не найден.');
      return sendJson(response, 200, { specialist });
    }
    if (method === 'PATCH') {
      return sendJson(response, 200, { specialist: updateSpecialist(id, await readJson(request)) });
    }
    if (method === 'DELETE') {
      removeSpecialist(id);
      return sendJson(response, 200, { message: 'Специалист удалён.' });
    }
  }

  if (pathname === '/api/interviews' && method === 'GET') {
    const specialistId = url.searchParams.get('specialistId');
    if (specialistId && !db.prepare('SELECT id FROM specialists WHERE id = ?').get(specialistId)) {
      throw new ApiError(404, 'Специалист не найден.');
    }
    return sendJson(response, 200, { interviews: listInterviews(specialistId), durationMinutes: INTERVIEW_DURATION_MINUTES });
  }
  if (pathname === '/api/interviews' && method === 'POST') {
    const result = createInterview(await readJson(request));
    return sendJson(response, 201, result);
  }
  if (segments[1] === 'interviews' && segments.length === 3) {
    const id = segments[2];
    if (method === 'GET') {
      const interview = getInterview(id);
      if (!interview) throw new ApiError(404, 'Собеседование не найдено.');
      return sendJson(response, 200, { interview, durationMinutes: INTERVIEW_DURATION_MINUTES });
    }
    if (method === 'PATCH') {
      return sendJson(response, 200, updateInterview(id, await readJson(request)));
    }
    if (method === 'DELETE') {
      const result = db.prepare('DELETE FROM interviews WHERE id = ?').run(id);
      if (result.changes === 0) throw new ApiError(404, 'Собеседование не найдено.');
      return sendJson(response, 200, { message: 'Собеседование удалено.' });
    }
  }
  if (segments[1] === 'interviews' && segments.length === 4 && segments[3] === 'assignment' && method === 'PATCH') {
    const id = segments[2];
    const input = assertObject(await readJson(request));
    if (!input.specialistId) throw new ApiError(400, 'Не выбран новый специалист.');
    const result = updateInterview(id, { specialistId: input.specialistId });
    return sendJson(response, 200, result);
  }

  throw new ApiError(404, 'Маршрут API не найден.');
}

function serveStatic(request, response, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400);
    response.end('Bad request');
    return;
  }
  const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = resolve(PUBLIC_DIR, relativePath);
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + sep)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
    return;
  }
  const extension = extname(filePath).toLowerCase();
  response.writeHead(200, {
    'Content-Type': MIME_TYPES[extension] ?? 'application/octet-stream',
    'Cache-Control': extension === '.html' ? 'no-cache' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(readFileSync(filePath));
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host ?? 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(request, response, url);
    } else if (request.method === 'GET' || request.method === 'HEAD') {
      serveStatic(request, response, url);
    } else {
      sendJson(response, 405, { error: 'Метод не поддерживается.' });
    }
  } catch (error) {
    if (error instanceof ApiError) {
      sendJson(response, error.status, { error: error.message, details: error.details });
    } else {
      console.error(error);
      sendJson(response, 500, { error: 'Внутренняя ошибка сервера.' });
    }
  }
});

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10);
server.listen(PORT, '0.0.0.0', () => {
  console.log(`FindHead запущен: http://localhost:${PORT}`);
  console.log(`SQLite: ${DB_PATH}`);
  console.log(`Длительность собеседования: ${INTERVIEW_DURATION_MINUTES} мин.`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
