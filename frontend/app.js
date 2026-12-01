const app = document.querySelector('#app');
const editor = document.querySelector('#editor');
const toast = document.querySelector('#toast');
const menu = { ringkasan: 'Ringkasan', tugas: 'Tugas', kuliah: 'Mata kuliah & kategori', jadwal: 'Jadwal belajar' };
const statuses = ['Belum mulai', 'Dikerjakan', 'Selesai'];
const priorities = ['Tinggi', 'Sedang', 'Rendah'];
const months = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];
const emptyData = () => ({ courses: [], tasks: [], sessions: [] });
let data = emptyData();
let user;
let authMode = 'login';
let query = '';
let courseFilter = '';
let activePage;
let toastTimer;
let restoreFocus;

async function api(path, method = 'GET', data) {
  const response = await fetch('/api' + path, {
    method,
    ...(data === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
  });
  if (response.status === 204) return;
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error);
    error.status = response.status;
    throw error;
  }
  return result;
}

function h(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function today() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
}

function dateLabel(value, options = { day: 'numeric', month: 'long', year: 'numeric' }) {
  return new Intl.DateTimeFormat('id-ID', { ...options, timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'));
}

function notify(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
}

function pageName() {
  const hash = location.hash.slice(1);
  return Object.hasOwn(menu, hash) ? hash : 'ringkasan';
}

function go(page) {
  if (location.hash === '#' + page) render();
  else location.hash = page;
}

function button(label, action, id = '', variant = 'primary') {
  return '<button type="button" class="btn ' + variant + '" data-action="' + h(action) + '" data-id="' + h(id) + '">' + h(label) + '</button>';
}

function field(label, name, value = '', type = 'text', attrs = '') {
  return '<label>' + h(label) + '<input name="' + name + '" type="' + type + '" value="' + h(value) + '" ' + attrs + '></label>';
}

function option(value, label, current) {
  return '<option value="' + h(value) + '"' + (value === current ? ' selected' : '') + '>' + h(label) + '</option>';
}

function select(label, name, options) {
  return '<label>' + h(label) + '<select name="' + name + '">' + options.join('') + '</select></label>';
}

function notes(value) {
  return '<label>Catatan<textarea name="notes" maxlength="1000" rows="3">' + h(value) + '</textarea></label>';
}

function courseName(id) {
  return data.courses.find(course => course.id === id)?.name || 'Tanpa mata kuliah';
}

function authView() {
  const registration = authMode === 'register';
  return `<main class="auth">
    <div class="auth-brand wordmark">StudyTrack<span>.</span></div>
    <section class="panel auth-card">
      <h1>${registration ? 'Daftar akun' : 'Masuk ke StudyTrack'}</h1>
      <p>${registration ? 'Buat akun untuk mulai menyusun tugas dan jadwal belajar.' : 'Kelola tugas, mata kuliah, dan jadwal belajarmu.'}</p>
      <form id="auth-form" class="stack">
        ${registration ? field('Nama', 'name', '', 'text', 'required maxlength="80" autocomplete="name"') : ''}
        ${field('Email', 'email', '', 'email', 'required maxlength="254" autocomplete="email"')}
        ${field('Kata sandi', 'password', '', 'password', 'required minlength="8" maxlength="128" autocomplete="' + (registration ? 'new-password' : 'current-password') + '"')}
        <div class="error" role="alert"></div>
        <button class="btn primary">${registration ? 'Daftar' : 'Masuk'}</button>
      </form>
      <p class="auth-switch">${registration ? 'Sudah punya akun?' : 'Belum punya akun?'} ${button(registration ? 'Masuk' : 'Daftar', 'switch-auth', '', 'link')}</p>
    </section>
  </main>`;
}

function heading(title, subtitle, action, label) {
  return `<header class="page-heading"><div><h1>${h(title)}</h1><p>${h(subtitle)}</p></div>${action ? button(label, action) : ''}</header>`;
}

function empty(message, action, label) {
  return `<div class="empty"><p>${h(message)}</p>${action ? button(label, action, '', 'secondary') : ''}</div>`;
}

function badge(value) {
  return '<span class="badge ' + (value === 'Selesai' ? 'done' : value === 'Tinggi' ? 'high' : value === 'Dikerjakan' ? 'ongoing' : '') + '">' + h(value) + '</span>';
}

function dashboard() {
  const open = data.tasks.filter(task => task.status !== 'Selesai').sort((a, b) => a.due.localeCompare(b.due));
  const due = open[0];
  const done = data.tasks.length - open.length;
  const percent = data.tasks.length ? Math.round(100 * done / data.tasks.length) : 0;
  const agenda = data.sessions.filter(session => session.date === today()).sort((a, b) => a.start.localeCompare(b.start));
  return heading('Ringkasan', 'Pantau tugas dan agenda belajarmu hari ini.', 'new-task', 'Tambah tugas') + `
    <div class="dashboard-top">
      <section class="deadline panel">
        <div class="eyebrow">Tenggat terdekat</div>
        <h2>${due ? h(due.title) : 'Tidak ada tugas terbuka'}</h2>
        <p>${due ? h(courseName(due.courseId) + ' · ' + dateLabel(due.due)) : 'Tugas yang belum selesai akan muncul di sini.'}</p>
        ${due ? button('Lihat tugas →', 'edit-task', due.id, 'link') : ''}
      </section>
      <section class="panel progress-panel">
        <div class="eyebrow">Progres tugas</div>
        <strong>${done} dari ${data.tasks.length}</strong>
        <p>Tugas selesai</p>
        <progress value="${percent}" max="100" aria-label="Persentase tugas selesai"></progress>
      </section>
    </div>
    <div class="dashboard-bottom">
      <section>
        <div class="section-title"><h2>Tugas terdekat</h2><a href="#tugas">Lihat semua →</a></div>
        <div class="panel">
          ${open.length ? open.slice(0, 5).map(task => `
            <button class="task-preview" data-action="edit-task" data-id="${h(task.id)}">
              <span class="date-tile"><strong>${task.due.slice(8)}</strong><small>${months[Number(task.due.slice(5, 7)) - 1]}</small></span>
              <span><strong>${h(task.title)}</strong><small>${h(courseName(task.courseId))}</small></span>
              ${badge(task.priority)}
            </button>`).join('') : empty('Belum ada tugas terdekat.')}
        </div>
      </section>
      <section>
        <div class="section-title"><h2>Agenda hari ini</h2><a href="#jadwal">Lihat jadwal →</a></div>
        <div class="panel">
          ${agenda.length ? agenda.map(session => `<button class="agenda-row" data-action="edit-session" data-id="${h(session.id)}"><time>${h(session.start)}</time><span>${h(session.title)}</span></button>`).join('') : empty('Belum ada sesi belajar hari ini.')}
        </div>
      </section>
    </div>`;
}

function taskRows() {
  const search = query.trim().toLowerCase();
  const rows = data.tasks.filter(task => (!courseFilter || task.courseId === courseFilter)
    && (task.title + ' ' + courseName(task.courseId)).toLowerCase().includes(search))
    .sort((a, b) => a.due.localeCompare(b.due));
  if (!rows.length) return empty(search || courseFilter ? 'Tidak ada tugas yang cocok.' : 'Belum ada tugas.');
  return `<div class="table-wrap"><table><thead><tr><th scope="col">Tugas</th><th scope="col">Tenggat</th><th scope="col">Prioritas</th><th scope="col">Status</th><th scope="col">Aksi</th></tr></thead><tbody>
    ${rows.map(task => `<tr>
      <td><strong>${h(task.title)}</strong><small>${h(courseName(task.courseId))}</small></td>
      <td>${h(dateLabel(task.due))}</td><td>${badge(task.priority)}</td><td>${badge(task.status)}</td>
      <td>${button('Edit', 'edit-task', task.id, 'link')}</td>
    </tr>`).join('')}
  </tbody></table></div>`;
}

function tasks() {
  return heading('Tugas', 'Atur tenggat, prioritas, dan status tugas.', 'new-task', 'Tambah tugas') + `
    <section class="panel">
      <div class="filters">
        <input id="task-search" type="search" aria-label="Cari tugas" placeholder="Cari tugas…" value="${h(query)}">
        <select id="course-filter" aria-label="Filter mata kuliah">
          ${option('', 'Semua mata kuliah', courseFilter)}${data.courses.map(course => option(course.id, course.name, courseFilter)).join('')}
        </select>
      </div>
      <div id="task-rows">${taskRows()}</div>
    </section>`;
}

function courses() {
  return heading(menu.kuliah, 'Kelompokkan tugas berdasarkan mata kuliah.', 'new-course', 'Tambah mata kuliah') + (
    data.courses.length ? `<section class="card-grid">${data.courses.map(course => `
      <article class="panel course-card">
        ${course.category ? badge(course.category) : ''}
        <h2>${h(course.name)}</h2>
        <p>${data.tasks.filter(task => task.courseId === course.id).length} tugas</p>
        <div class="row-actions">${button('Lihat tugas →', 'course-tasks', course.id, 'link')}${button('Edit', 'edit-course', course.id, 'secondary')}</div>
      </article>`).join('')}</section>` : `<section class="panel">${empty('Belum ada mata kuliah.')}</section>`);
}

function schedule() {
  const sorted = [...data.sessions].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const grouped = Map.groupBy(sorted, session => session.date);
  return heading('Jadwal belajar', 'Susun sesi belajar dan kaitkan dengan tugas.', 'new-session', 'Tambah sesi') + (
    grouped.size ? Array.from(grouped, ([date, sessions]) => `
      <section class="panel schedule-group"><h2>${h(dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</h2>
      ${sessions.map(session => `<div class="schedule-row"><time>${h(session.start)} - ${h(session.end)}</time><div><strong>${h(session.title)}</strong>
        ${session.taskId ? '<small>' + h(data.tasks.find(task => task.id === session.taskId)?.title) + '</small>' : ''}</div>
        ${button('Edit', 'edit-session', session.id, 'link')}</div>`).join('')}</section>`).join('') :
      `<section class="panel">${empty('Belum ada sesi belajar.')}</section>`);
}

function render() {
  if (!user) {
    app.innerHTML = authView();
    return;
  }
  const page = pageName();
  const views = { ringkasan: dashboard, tugas: tasks, kuliah: courses, jadwal: schedule };
  app.innerHTML = `<div class="shell">
    <aside class="sidebar"><a class="wordmark" href="#ringkasan">StudyTrack<span>.</span></a>
      <div class="nav-caption">Ruang belajar</div>
      <nav aria-label="Menu utama">${Object.entries(menu).map(([key, label]) => `<a href="#${key}"${key === page ? ' aria-current="page"' : ''}>${h(label)}</a>`).join('')}</nav>
      <div class="profile"><strong>${h(user.name)}</strong>${button('Keluar', 'logout', '', 'link')}</div>
    </aside>
    <div class="workspace">
      <div class="topbar"><span>Ruang belajar / <strong>${h(menu[page])}</strong></span><time datetime="${today()}">${h(dateLabel(today(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</time></div>
      <main>${views[page]()}</main>
    </div>
  </div>`;
}

const editors = {
  task: {
    collection: 'tasks', label: 'tugas',
    fields: (task = {}) => `
      ${field('Judul tugas', 'title', task.title, 'text', 'required maxlength="120" autofocus')}
      ${select('Mata kuliah', 'courseId', [option('', 'Tanpa mata kuliah', task.courseId), ...data.courses.map(course => option(course.id, course.name, task.courseId))])}
      ${field('Tenggat', 'due', task.due ?? today(), 'date', 'required')}
      <div class="field-grid">
        ${select('Prioritas', 'priority', priorities.map(value => option(value, value, task.priority ?? 'Sedang')))}
        ${select('Status', 'status', statuses.map(value => option(value, value, task.status)))}
      </div>${notes(task.notes)}`
  },
  course: {
    collection: 'courses', label: 'mata kuliah',
    fields: (course = {}) => `
      ${field('Nama mata kuliah', 'name', course.name, 'text', 'required maxlength="100" autofocus')}
      ${field('Kategori', 'category', course.category, 'text', 'maxlength="60"')}`
  },
  session: {
    collection: 'sessions', label: 'sesi belajar',
    fields: (session = {}) => `
      ${field('Judul sesi', 'title', session.title, 'text', 'required maxlength="120" autofocus')}
      ${select('Tugas terkait', 'taskId', [option('', 'Tanpa tugas', session.taskId), ...data.tasks.map(task => option(task.id, task.title, session.taskId))])}
      ${field('Tanggal', 'date', session.date ?? today(), 'date', 'required')}
      <div class="field-grid">
        ${field('Jam mulai', 'start', session.start ?? '09:00', 'time', 'required')}
        ${field('Jam selesai', 'end', session.end ?? '10:00', 'time', 'required')}
      </div>${notes(session.notes)}`
  }
};

function showEditor(key, id, preset) {
  const { collection, label, fields } = editors[key];
  const item = id ? data[collection].find(row => row.id === id) : preset;
  if (id && !item) return;
  if (!editor.open) restoreFocus = document.activeElement;
  editor.innerHTML = `<form class="stack editor-form" data-collection="${collection}" data-id="${h(id)}" data-next-page="${key === 'session' && preset?.taskId ? 'jadwal' : ''}">
    <header><h2 id="editor-title">${id ? 'Edit ' : 'Tambah '}${label}</h2>${button('Tutup', 'close-editor', '', 'link')}</header>
    ${fields(item)}
    <div class="error" role="alert"></div>
    <footer>
      ${id ? button('Hapus', 'confirm-delete', id, 'danger') : ''}
      ${id && key === 'task' ? button('Jadwalkan belajar', 'schedule-task', id, 'secondary') : ''}
      <button class="btn primary">Simpan</button>
    </footer>
  </form>`;
  if (!editor.open) editor.showModal();
  editor.querySelector('[autofocus]')?.focus();
}

async function refresh() {
  data = await api('/dashboard');
  if (courseFilter && !data.courses.some(course => course.id === courseFilter)) courseFilter = '';
}

function resetUser() {
  user = null;
  data = emptyData();
  authMode = 'login';
  query = '';
  courseFilter = '';
  activePage = undefined;
  if (editor.open) editor.close();
  render();
}

function handleError(error, target) {
  if (error.status === 401 && user) {
    resetUser();
    notify('Sesi berakhir. Silakan masuk kembali.');
    return;
  }
  const message = error instanceof TypeError ? 'Server tidak dapat dihubungi.' : error.message;
  if (target) target.textContent = message;
  else notify(message);
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.matches('#auth-form, .editor-form')) return;
  event.preventDefault();
  const submit = event.submitter || form.querySelector('button.primary');
  if (submit.disabled) return;
  const errorBox = form.querySelector('.error');
  const fields = Object.fromEntries(new FormData(form));
  submit.disabled = true;
  errorBox.textContent = '';
  try {
    if (form.id === 'auth-form') {
      const result = await api('/' + authMode, 'POST', fields);
      await refresh();
      user = result.user;
      go('ringkasan');
    } else {
      const { collection, id, nextPage } = form.dataset;
      await api('/' + collection + (id ? '/' + id : ''), id ? 'PUT' : 'POST', fields);
      editor.close();
      await refresh();
      if (nextPage) go(nextPage);
      else render();
      notify('Data tersimpan.');
    }
  } catch (error) {
    handleError(error, form.isConnected && (form.id === 'auth-form' || editor.open) ? errorBox : undefined);
  } finally {
    submit.disabled = false;
  }
});

document.addEventListener('click', async event => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const { action, id } = control.dataset;
  const edit = /^(new|edit)-(task|course|session)$/.exec(action);
  if (edit) return showEditor(edit[2], id, edit[2] === 'task' ? { courseId: courseFilter } : undefined);
  switch (action) {
    case 'switch-auth':
      authMode = authMode === 'login' ? 'register' : 'login';
      return render();
    case 'close-editor':
      return editor.close();
    case 'course-tasks':
      query = '';
      courseFilter = id;
      return go('tugas');
    case 'schedule-task': {
      const task = data.tasks.find(row => row.id === id);
      if (task) showEditor('session', '', { title: 'Belajar untuk ' + task.title.slice(0, 106), taskId: id });
      return;
    }
    case 'confirm-delete': {
      const form = control.closest('form');
      if (!window.confirm('Hapus data ini?')) return;
      control.disabled = true;
      try {
        await api('/' + form.dataset.collection + '/' + id, 'DELETE');
        editor.close();
        await refresh();
        render();
        notify('Data dihapus.');
      } catch (error) {
        handleError(error, editor.open ? form.querySelector('.error') : undefined);
      } finally {
        control.disabled = false;
      }
      return;
    }
    case 'logout':
      try {
        await api('/logout', 'POST');
        resetUser();
      } catch (error) {
        handleError(error);
      }
  }
});

app.addEventListener('input', event => {
  if (event.target.id !== 'task-search') return;
  query = event.target.value;
  document.querySelector('#task-rows').innerHTML = taskRows();
});

app.addEventListener('change', event => {
  if (event.target.id !== 'course-filter') return;
  courseFilter = event.target.value;
  document.querySelector('#task-rows').innerHTML = taskRows();
});

editor.addEventListener('close', () => {
  if (restoreFocus?.isConnected) restoreFocus.focus();
});

window.addEventListener('hashchange', () => {
  const next = pageName();
  if (activePage === 'tugas' && next !== 'tugas') {
    query = '';
    courseFilter = '';
  }
  activePage = next;
  render();
});

async function boot() {
  app.innerHTML = '<main class="auth"><p>Memuat StudyTrack…</p></main>';
  try {
    const result = await api('/me');
    await refresh();
    user = result.user;
  } catch (error) {
    if (error.status !== 401) handleError(error);
  }
  activePage = pageName();
  render();
}

boot();
