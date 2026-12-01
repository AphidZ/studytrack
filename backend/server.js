import { createServer } from 'node:http';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { openStore } from './store.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const store = openStore(resolve(process.env.STUDYTRACK_DATA || resolve(root, 'data/studytrack.json')));
const sessionsByToken = new Map();
const sessionAge = 24 * 60 * 60;
const secureCookie = process.env.STUDYTRACK_SECURE_COOKIE === '1' ? '; Secure' : '';
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']]
].map(([url, [file, mime]]) => [url, [readFileSync(resolve(root, 'frontend', file)), mime]]));

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function reply(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

function validate(condition, message, status = 400) {
  if (!condition) throw new RequestError(status, message);
}

async function readBody(req) {
  validate((req.headers['content-type'] || '').split(';')[0] === 'application/json', 'Gunakan JSON.', 415);
  const chunks = [];
  let size = 0;
  let tooLarge = false;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16384) tooLarge = true;
    if (!tooLarge) chunks.push(chunk);
  }
  validate(!tooLarge, 'Data terlalu besar.', 413);
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw new RequestError(400, 'JSON tidak valid.');
  }
  validate(data && typeof data === 'object' && !Array.isArray(data), 'Format data tidak valid.');
  return data;
}

function field(value, label, max, required = true) {
  validate(typeof value === 'string' || (!required && value == null), label + ' tidak valid.');
  const result = (value ?? '').trim();
  validate((!required || result.length > 0) && result.length <= max, label + ' tidak valid.');
  return result;
}

function day(value, label) {
  validate(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), label + ' tidak valid.');
  const time = Date.parse(value);
  validate(Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value, label + ' tidak valid.');
  return value;
}

function clock(value) {
  validate(typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value), 'Jam tidak valid.');
  return value;
}

function belongsTo(items, id, userId, label, status = 400) {
  const item = items.find(row => row.id === id && row.userId === userId);
  validate(item, label + ' tidak ditemukan.', status);
  return item;
}

const resource = {
  courses(data) {
    return { name: field(data.name, 'Nama mata kuliah', 100), category: field(data.category, 'Kategori', 60, false) };
  },
  tasks(data, db, userId) {
    const courseId = field(data.courseId, 'Mata kuliah', 36, false);
    if (courseId) belongsTo(db.courses, courseId, userId, 'Mata kuliah');
    validate(['Tinggi', 'Sedang', 'Rendah'].includes(data.priority), 'Prioritas tidak valid.');
    validate(['Belum mulai', 'Dikerjakan', 'Selesai'].includes(data.status), 'Status tidak valid.');
    return {
      title: field(data.title, 'Judul tugas', 120), courseId, due: day(data.due, 'Tenggat'),
      priority: data.priority, status: data.status, notes: field(data.notes, 'Catatan', 1000, false)
    };
  },
  sessions(data, db, userId) {
    const taskId = field(data.taskId, 'Tugas', 36, false);
    if (taskId) belongsTo(db.tasks, taskId, userId, 'Tugas');
    const start = clock(data.start);
    const end = clock(data.end);
    validate(end > start, 'Jam selesai harus setelah jam mulai.');
    return {
      title: field(data.title, 'Judul sesi', 120), taskId, date: day(data.date, 'Tanggal'),
      start, end, notes: field(data.notes, 'Catatan', 1000, false)
    };
  }
};

function getToken(req) {
  return /(?:^|;\s*)studytrack=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
}

function userFor(req) {
  const token = getToken(req);
  const session = sessionsByToken.get(token);
  if (!session) return null;
  if (session.expires <= Date.now()) {
    sessionsByToken.delete(token);
    return null;
  }
  return store.read().users.find(user => user.id === session.userId);
}

function publicUser({ id, name, email }) {
  return { id, name, email };
}

function setCookie(token, age) {
  return 'studytrack=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + age + secureCookie;
}

function startSession(req, res, user, status) {
  const now = Date.now();
  for (const [token, session] of sessionsByToken) {
    if (session.expires <= now) sessionsByToken.delete(token);
  }
  sessionsByToken.delete(getToken(req));
  const token = randomBytes(32).toString('hex');
  sessionsByToken.set(token, { userId: user.id, expires: now + sessionAge * 1000 });
  reply(res, status, { user: publicUser(user) }, { 'Set-Cookie': setCookie(token, sessionAge) });
}

async function route(req, res) {
  const { method } = req;
  const path = new URL(req.url, 'http://localhost').pathname;
  if (method === 'GET' && assets.has(path)) {
    const [body, mime] = assets.get(path);
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    });
    return res.end(body);
  }
  validate(path.startsWith('/api/'), 'Halaman tidak ditemukan.', 404);
  if (method !== 'GET' && req.headers.origin) {
    const allowedOrigins = ['http://' + req.headers.host, 'https://' + req.headers.host];
    validate(allowedOrigins.includes(req.headers.origin), 'Asal permintaan tidak diizinkan.', 403);
  }

  if (method === 'POST' && (path === '/api/register' || path === '/api/login')) {
    const data = await readBody(req);
    const email = field(data.email, 'Email', 254).toLowerCase();
    validate(/^\S+@[^\s@]+\.[^\s@]+$/.test(email), 'Email tidak valid.');
    validate(typeof data.password === 'string' && data.password.length >= 8 && data.password.length <= 128, 'Kata sandi harus berisi 8 sampai 128 karakter.');
    if (path === '/api/register') {
      const name = field(data.name, 'Nama', 80);
      validate(!store.read().users.some(user => user.email === email), 'Email sudah terdaftar.', 409);
      const salt = randomBytes(16).toString('hex');
      const passwordHash = scryptSync(data.password, salt, 64).toString('hex');
      const user = { id: randomUUID(), name, email, salt, passwordHash };
      store.change(db => db.users.push(user));
      return startSession(req, res, user, 201);
    }
    const user = store.read().users.find(row => row.email === email);
    const hash = scryptSync(data.password, user?.salt ?? 'studytrack-login-fallback', 64);
    validate(user && timingSafeEqual(Buffer.from(user.passwordHash, 'hex'), hash), 'Email atau kata sandi salah.', 401);
    return startSession(req, res, user, 200);
  }

  if (method === 'POST' && path === '/api/logout') {
    sessionsByToken.delete(getToken(req));
    return reply(res, 204, undefined, { 'Set-Cookie': setCookie('', 0) });
  }
  const user = userFor(req);
  validate(user, 'Silakan masuk terlebih dahulu.', 401);
  if (method === 'GET' && path === '/api/me') return reply(res, 200, { user: publicUser(user) });
  if (method === 'GET' && path === '/api/dashboard') {
    const db = store.read();
    return reply(res, 200, Object.fromEntries(Object.keys(resource).map(key => [key, db[key].filter(item => item.userId === user.id)])));
  }

  const match = /^\/api\/(courses|tasks|sessions)(?:\/([a-f0-9-]{36}))?$/.exec(path);
  validate(match, 'Endpoint tidak ditemukan.', 404);
  const [, key, id] = match;
  if (method === 'GET' && !id) return reply(res, 200, store.read()[key].filter(item => item.userId === user.id));

  if ((method === 'POST' && !id) || (method === 'PUT' && id)) {
    const data = await readBody(req);
    const record = store.change(db => {
      const previous = id ? belongsTo(db[key], id, user.id, 'Data', 404) : null;
      const fields = resource[key](data, db, user.id);
      if (previous) return Object.assign(previous, fields);
      const entry = { id: randomUUID(), userId: user.id, ...fields };
      db[key].push(entry);
      return entry;
    });
    return reply(res, id ? 200 : 201, record);
  }

  if (method === 'DELETE' && id) {
    store.change(db => {
      const item = belongsTo(db[key], id, user.id, 'Data', 404);
      db[key] = db[key].filter(row => row !== item);
      if (key === 'courses') {
        for (const task of db.tasks) if (task.courseId === id) task.courseId = '';
      }
      if (key === 'tasks') {
        for (const session of db.sessions) if (session.taskId === id) session.taskId = '';
      }
    });
    return reply(res, 204);
  }
  return reply(res, 405, { error: 'Metode tidak didukung.' });
}

const server = createServer((req, res) => {
  route(req, res).catch(error => {
    if (error instanceof RequestError) return reply(res, error.status, { error: error.message });
    console.error(error);
    return reply(res, 500, { error: 'Terjadi kesalahan pada server.' });
  });
});
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
server.listen(port, host, () => console.log('StudyTrack tersedia di http://' + host + ':' + server.address().port));
