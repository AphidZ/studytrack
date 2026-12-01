const app = document.querySelector('#app');
const editor = document.querySelector('#editor');
const deleteDialog = document.querySelector('#delete-dialog');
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

function notify(message, tone = 'success') {
  toast.textContent = message;
  toast.dataset.tone = tone;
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

const icons = {
  add: '<path d="M12 5v14M5 12h14"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4 4"/>',
  trash: '<path d="M4 7h16M10 11v6m4-6v6M9 7V4h6v3m3 0-1 13H7L6 7"/>'
};

function icon(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + icons[name] + '</svg>';
}

function field(label, name, value = '', type = 'text', attrs = '') {
  return '<label>' + h(label) + '<input name="' + name + '" type="' + type + '" value="' + h(value) + '" ' + attrs + '></label>';
}

function choice(value, label = value) {
  return { value, label };
}

function select({ label, name, options, value, id = 'field-' + name, showLabel = true }) {
  const current = options.find(option => option.value === value) ?? options[0];
  return `<div class="select-field" data-select>
    <label id="${id}-label" for="${id}"${showLabel ? '' : ' class="sr-only"'}>${h(label)}</label>
    <button type="button" class="select-trigger" id="${id}" role="combobox" aria-expanded="false"
      aria-controls="${id}-options" aria-labelledby="${id}-label ${id}-value">
      <span id="${id}-value" class="select-value" title="${h(current.label)}">${h(current.label)}</span>${icon('chevron')}
    </button>
    <div class="select-options" id="${id}-options" role="listbox" aria-labelledby="${id}-label" hidden>
      ${options.map((option, index) => `<div class="select-option" id="${id}-option-${index}" role="option"
        data-value="${h(option.value)}" aria-selected="${option === current}" title="${h(option.label)}"><span>${h(option.label)}</span>${icon('check')}</div>`).join('')}
    </div>
    <input type="hidden" name="${name}" value="${h(current.value)}">
  </div>`;
}

let openSelect;
let typing = '';
let lastTyped = 0;

function closeSelect() {
  if (!openSelect) return;
  const trigger = openSelect.querySelector('.select-trigger');
  openSelect.querySelector('.select-options').hidden = true;
  trigger.setAttribute('aria-expanded', 'false');
  trigger.removeAttribute('aria-activedescendant');
  openSelect = undefined;
  typing = '';
}

function highlightOption(option) {
  const list = option.parentElement;
  list.querySelector('.is-active')?.classList.remove('is-active');
  option.classList.add('is-active');
  const trigger = list.parentElement.querySelector('.select-trigger');
  trigger.setAttribute('aria-activedescendant', option.id);
  const row = option.getBoundingClientRect();
  const bounds = list.getBoundingClientRect();
  if (row.top < bounds.top) list.scrollTop -= bounds.top - row.top + 4;
  if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom + 4;
}

function placeOptions() {
  if (!openSelect) return;
  const field = openSelect;
  const trigger = field.querySelector('.select-trigger').getBoundingClientRect();
  const list = field.querySelector('.select-options');
  const dialog = field.closest('dialog');
  const top = dialog?.querySelector('header').getBoundingClientRect().bottom ?? 0;
  const bottom = dialog?.querySelector('footer').getBoundingClientRect().top ?? window.innerHeight;
  const above = trigger.top - Math.max(0, top) - 12;
  const below = Math.min(window.innerHeight, bottom) - trigger.bottom - 12;
  const desired = Math.min(list.scrollHeight + 2, 248);
  const openAbove = below < desired && above > below;
  field.classList.toggle('open-above', openAbove);
  list.style.maxHeight = Math.max(54, Math.min(desired, openAbove ? above : below)) + 'px';
}

function showSelect(field) {
  closeSelect();
  openSelect = field;
  field.querySelector('.select-trigger').setAttribute('aria-expanded', 'true');
  field.querySelector('.select-options').hidden = false;
  placeOptions();
  highlightOption(field.querySelector('[aria-selected="true"]'));
}

function chooseOption(option) {
  const field = option.closest('[data-select]');
  const input = field.querySelector('input');
  const changed = input.value !== option.dataset.value;
  field.querySelector('[aria-selected="true"]').setAttribute('aria-selected', 'false');
  option.setAttribute('aria-selected', 'true');
  const selected = field.querySelector('.select-value');
  selected.textContent = option.querySelector('span').textContent;
  selected.title = selected.textContent;
  input.value = option.dataset.value;
  closeSelect();
  field.querySelector('.select-trigger').focus();
  if (changed) input.dispatchEvent(new Event('change', { bubbles: true }));
}

document.addEventListener('keydown', event => {
  const trigger = event.target.closest('.select-trigger');
  if (!trigger) return;
  const field = trigger.closest('[data-select]');
  const key = event.key;
  if (key === 'Escape' && openSelect === field) {
    event.preventDefault();
    closeSelect();
    return;
  }
  if (key === 'Tab') {
    closeSelect();
    return;
  }
  const activate = key === 'Enter' || key === ' ';
  const move = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'].includes(key);
  const type = key.length === 1 && !activate && !event.ctrlKey && !event.metaKey && !event.altKey;
  if (!activate && !move && !type) return;
  event.preventDefault();
  const wasOpen = openSelect === field;
  if (!wasOpen) showSelect(field);
  const options = Array.from(field.querySelectorAll('[role="option"]'));
  const current = options.findIndex(option => option.classList.contains('is-active'));
  if (activate) {
    if (wasOpen) chooseOption(options[current]);
    return;
  }
  if (type) {
    const now = Date.now();
    const letter = key.toLocaleLowerCase('id-ID');
    typing = now - lastTyped < 650 ? typing + letter : letter;
    lastTyped = now;
    const repeated = [...typing].every(char => char === letter);
    const prefix = repeated ? letter : typing;
    const ordered = repeated ? [...options.slice(current + 1), ...options.slice(0, current + 1)] : options;
    const found = ordered.find(option => option.textContent.trim().toLocaleLowerCase('id-ID').startsWith(prefix));
    if (found) highlightOption(found);
    return;
  }
  const steps = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5 };
  const next = key === 'Home' ? 0 : key === 'End' ? options.length - 1 : current + steps[key];
  highlightOption(options[Math.max(0, Math.min(next, options.length - 1))]);
});

document.addEventListener('pointerdown', event => {
  if (openSelect && !openSelect.contains(event.target)) closeSelect();
  if (event.target.closest('.select-option') && event.pointerType === 'mouse') event.preventDefault();
});

document.addEventListener('focusin', event => {
  if (openSelect && !openSelect.contains(event.target)) closeSelect();
});

window.addEventListener('resize', placeOptions);
window.addEventListener('scroll', placeOptions, { passive: true });
editor.addEventListener('scroll', placeOptions, { passive: true });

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
      <form id="auth-form" class="stack" novalidate>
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
  return `<header class="page-heading"><div><h1>${h(title)}</h1><p>${h(subtitle)}</p></div>
    <button type="button" class="btn primary add-button" data-action="${action}">${icon('add')}${h(label)}</button></header>`;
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
  if (!rows.length) {
    return search || courseFilter ? empty('Tidak ada tugas yang cocok.', 'clear-filters', 'Reset filter')
      : empty('Belum ada tugas. Tambahkan tugas untuk mencatat tenggatmu.');
  }
  return `<div class="table-wrap"><table role="table"><thead role="rowgroup"><tr role="row"><th scope="col">Tugas</th><th scope="col">Tenggat</th><th scope="col">Prioritas</th><th scope="col">Status</th><th scope="col">Aksi</th></tr></thead><tbody role="rowgroup">
    ${rows.map(task => `<tr role="row">
      <td role="cell" class="task-name"><strong>${h(task.title)}</strong><small>${h(courseName(task.courseId))}</small></td>
      <td role="cell" class="task-due"><span class="mobile-label">Tenggat</span><time datetime="${h(task.due)}">${h(dateLabel(task.due))}</time></td>
      <td role="cell" class="task-priority"><span class="mobile-label">Prioritas</span>${badge(task.priority)}</td>
      <td role="cell" class="task-status"><span class="mobile-label">Status</span>${badge(task.status)}</td>
      <td role="cell" class="task-action">${button('Edit', 'edit-task', task.id, 'secondary')}</td>
    </tr>`).join('')}
  </tbody></table></div>`;
}

function tasks() {
  return heading('Tugas', 'Atur tenggat, prioritas, dan status tugas.', 'new-task', 'Tambah tugas') + `
    <section class="panel">
      <div class="filters">
        <div class="search-field">${icon('search')}<input id="task-search" type="search" aria-label="Cari tugas" placeholder="Cari tugas…" value="${h(query)}"></div>
        ${select({
          label: 'Filter mata kuliah', name: 'courseFilter', id: 'course-filter', showLabel: false, value: courseFilter,
          options: [choice('', 'Semua mata kuliah'), ...data.courses.map(course => choice(course.id, course.name))]
        })}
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
        ${button('Edit', 'edit-session', session.id, 'secondary')}</div>`).join('')}</section>`).join('') :
      `<section class="panel">${empty('Belum ada sesi belajar.')}</section>`);
}

function render() {
  closeSelect();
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
    collection: 'tasks', label: 'tugas', itemName: task => task.title,
    fields: (task = {}) => `
      ${field('Judul tugas', 'title', task.title, 'text', 'required maxlength="120" autofocus')}
      ${select({
        label: 'Mata kuliah', name: 'courseId', value: task.courseId,
        options: [choice('', 'Tanpa mata kuliah'), ...data.courses.map(course => choice(course.id, course.name))]
      })}
      ${field('Tenggat', 'due', task.due ?? today(), 'date', 'required')}
      <div class="field-grid">
        ${select({ label: 'Prioritas', name: 'priority', options: priorities.map(value => choice(value)), value: task.priority ?? 'Sedang' })}
        ${select({ label: 'Status', name: 'status', options: statuses.map(value => choice(value)), value: task.status })}
      </div>${notes(task.notes)}`
  },
  course: {
    collection: 'courses', label: 'mata kuliah', itemName: course => course.name,
    fields: (course = {}) => `
      ${field('Nama mata kuliah', 'name', course.name, 'text', 'required maxlength="100" autofocus')}
      ${field('Kategori', 'category', course.category, 'text', 'maxlength="60"')}`
  },
  session: {
    collection: 'sessions', label: 'sesi belajar', itemName: session => session.title,
    fields: (session = {}) => `
      ${field('Judul sesi', 'title', session.title, 'text', 'required maxlength="120" autofocus')}
      ${select({
        label: 'Tugas terkait', name: 'taskId', value: session.taskId,
        options: [choice('', 'Tanpa tugas'), ...data.tasks.map(task => choice(task.id, task.title))]
      })}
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
  closeSelect();
  if (!editor.open) restoreFocus = document.activeElement;
  editor.innerHTML = `<form class="editor-form" novalidate data-kind="${key}" data-collection="${collection}" data-id="${h(id)}" data-next-page="${key === 'session' && preset?.taskId ? 'jadwal' : ''}">
    <header>
      <h2 id="editor-title">${id ? 'Edit ' : 'Tambah '}${label}</h2>
      <button type="button" class="btn icon-button" data-action="close-editor" aria-label="Tutup">${icon('close')}</button>
    </header>
    <div class="editor-fields stack">${fields(item)}<div class="error" role="alert"></div></div>
    <footer>
      ${id ? `<button type="button" class="btn danger" data-action="confirm-delete" data-id="${h(id)}">${icon('trash')}Hapus</button>` : ''}
      <div class="editor-actions">
        ${id && key === 'task' ? button('Jadwalkan belajar', 'schedule-task', id, 'secondary') : button('Batal', 'close-editor', '', 'secondary')}
        <button class="btn primary">Simpan</button>
      </div>
    </footer>
  </form>`;
  if (!editor.open) editor.showModal();
  editor.scrollTop = 0;
  editor.querySelector('[autofocus]')?.focus();
}

function showDelete(form) {
  const key = form.dataset.kind;
  const { collection, label, itemName } = editors[key];
  const item = data[collection].find(row => row.id === form.dataset.id);
  if (!item) return;
  const effects = {
    task: data.sessions.some(session => session.taskId === item.id) ? ' Sesi belajar yang terkait tetap ada tanpa tautan ke tugas ini.' : '',
    course: data.tasks.some(task => task.courseId === item.id) ? ' Tugas yang terkait tetap ada tanpa mata kuliah.' : '',
    session: ''
  };
  deleteDialog.innerHTML = `<form class="delete-form" data-collection="${collection}" data-id="${h(item.id)}">
    <div class="delete-icon">${icon('trash')}</div>
    <h2 id="delete-title">Hapus ${label}?</h2>
    <p id="delete-description"><strong>${h(itemName(item))}</strong> akan dihapus.${effects[key]}</p>
    <div class="error" role="alert"></div>
    <footer>
      <button type="button" class="btn secondary" data-action="cancel-delete" autofocus>Batal</button>
      <button class="btn destructive">Hapus ${label}</button>
    </footer>
  </form>`;
  deleteDialog.showModal();
}

function setBusy(form, submit, message) {
  const buttons = Array.from(form.querySelectorAll('button'));
  const label = submit.textContent;
  form.setAttribute('aria-busy', 'true');
  for (const button of buttons) button.disabled = true;
  submit.textContent = message;
  return () => {
    form.removeAttribute('aria-busy');
    for (const button of buttons) button.disabled = false;
    submit.textContent = label;
  };
}

function invalidField(form, errorBox) {
  const invalid = Array.from(form.elements).find(field => field.willValidate
    && (!field.validity.valid || (field.required && !field.value.trim())));
  if (!invalid) return false;
  const label = invalid.labels?.[0]?.firstChild.textContent.trim();
  const validity = invalid.validity;
  errorBox.textContent = validity.typeMismatch ? 'Masukkan alamat email yang valid.'
    : invalid.name === 'password' && invalid.value ? 'Kata sandi harus berisi 8 sampai 128 karakter.'
      : 'Periksa kolom ' + label + '.';
  invalid.setAttribute('aria-invalid', 'true');
  invalid.focus();
  return true;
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
  if (deleteDialog.open) deleteDialog.close();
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
  else notify(message, 'error');
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.matches('#auth-form, .editor-form, .delete-form')) return;
  event.preventDefault();
  if (form.hasAttribute('aria-busy')) return;
  const submit = event.submitter || form.querySelector('.primary, .destructive');
  const errorBox = form.querySelector('.error');
  errorBox.textContent = '';
  for (const field of form.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
  if (invalidField(form, errorBox)) return;
  const { collection, id, nextPage } = form.dataset;
  const fields = Object.fromEntries(new FormData(form));
  if (collection === 'sessions' && fields.end <= fields.start) {
    errorBox.textContent = 'Jam selesai harus setelah jam mulai.';
    form.elements.end.setAttribute('aria-invalid', 'true');
    form.elements.end.focus();
    return;
  }
  const deleting = form.matches('.delete-form');
  const finish = setBusy(form, submit, deleting ? 'Menghapus…' : form.id === 'auth-form' ? 'Memproses…' : 'Menyimpan…');
  try {
    if (form.id === 'auth-form') {
      const result = await api('/' + authMode, 'POST', fields);
      await refresh();
      user = result.user;
      go('ringkasan');
    } else {
      const endpoint = '/' + collection + (id ? '/' + id : '');
      if (deleting) {
        await api(endpoint, 'DELETE');
        deleteDialog.close();
      } else {
        await api(endpoint, id ? 'PUT' : 'POST', fields);
      }
      editor.close();
      await refresh();
      if (nextPage) go(nextPage);
      else {
        render();
        app.querySelector('.add-button')?.focus({ preventScroll: true });
      }
      notify(deleting ? 'Data dihapus.' : 'Data tersimpan.');
    }
  } catch (error) {
    const showing = form.isConnected && (form.id === 'auth-form' || form.closest('dialog')?.open);
    handleError(error, showing ? errorBox : undefined);
  } finally {
    finish();
    if (deleting && deleteDialog.open) deleteDialog.querySelector('[data-action="cancel-delete"]')?.focus();
  }
});

document.addEventListener('click', async event => {
  const option = event.target.closest('.select-option');
  if (option && openSelect?.contains(option)) return chooseOption(option);
  const trigger = event.target.closest('.select-trigger');
  if (trigger) {
    const field = trigger.closest('[data-select]');
    return openSelect === field ? closeSelect() : showSelect(field);
  }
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
    case 'cancel-delete':
      return deleteDialog.close();
    case 'clear-filters':
      query = '';
      courseFilter = '';
      render();
      document.querySelector('#task-search')?.focus();
      return;
    case 'course-tasks':
      query = '';
      courseFilter = id;
      return go('tugas');
    case 'schedule-task': {
      const task = data.tasks.find(row => row.id === id);
      if (task) showEditor('session', '', { title: 'Belajar untuk ' + task.title.slice(0, 106), taskId: id });
      return;
    }
    case 'confirm-delete':
      return showDelete(control.closest('form'));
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
  if (event.target.name !== 'courseFilter') return;
  courseFilter = event.target.value;
  document.querySelector('#task-rows').innerHTML = taskRows();
});

document.addEventListener('input', event => {
  if (event.target.matches('input, textarea')) event.target.removeAttribute('aria-invalid');
});

for (const dialog of [editor, deleteDialog]) {
  dialog.addEventListener('cancel', event => {
    if (dialog.querySelector('form[aria-busy]')) event.preventDefault();
  });
}

editor.addEventListener('close', () => {
  if (openSelect && editor.contains(openSelect)) closeSelect();
  if (!editor.open && restoreFocus?.isConnected) restoreFocus.focus({ preventScroll: true });
});

deleteDialog.addEventListener('close', () => {
  if (editor.open && !deleteDialog.open) editor.querySelector('[data-action="confirm-delete"]')?.focus();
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
