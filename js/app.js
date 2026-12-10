import { api, getToken, setToken, errorText } from "./api.js";
import { tr, getLang, setLang, installDom } from "./i18n.js";

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uc = s => `<span translate="no">${esc(s)}</span>`;
const appEl = $("#app"), authEl = $("#auth"), view = $("#view"), modal = $("#modal"), modalContent = $("#modal-content");

const state = { user: null, goal: null, today: null, view: "today", email: "", stats: null, statsAt: 0, calMonth: null, statsLoading: false, support: null, feed: { scope: "following", posts: null }, me: null, userView: null };
const KINDS = [
  ["book", "Читати книгу", "Сторінка за сторінкою"],
  ["practice", "Вчитись або програмувати", "Хвилини практики щодня"],
  ["sport", "Спорт і рух", "Скільки хвилин рухались"],
  ["custom", "Своя ціль", "Зробив чи ні"],
];
const KIND_TAG = { book: "ЧИТАННЯ", practice: "ПРАКТИКА", sport: "РУХ", custom: "ЦІЛЬ" };
const DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];
const STYLES = [
  ["soft", "М’яко", "Одне нагадування в обраний час"],
  ["firm", "Твердо", "Нагадування і ще одне через 2 години"],
  ["tough", "Жорстко", "Повтори через 1 і через 4 години"],
];

/* ---------- допоміжне ---------- */
function toast(msg) { const el = $("#toast"); el.textContent = tr(msg); el.classList.add("show"); setTimeout(() => el.classList.remove("show"), 2600); }
async function busy(btn, label, fn) {
  const old = btn.textContent; btn.disabled = true; btn.textContent = label;
  try { await fn(); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = old; } }
}
function openModal(html) { modalContent.innerHTML = `<div class="modal-inner">${html}</div>`; if (!modal.open) modal.showModal(); }
function closeModal() { if (modal.open) modal.close(); }

/* ---------- вхід ---------- */
function langSwitch() {
  const l = getLang();
  return `<div class="lang" translate="no"><button type="button" class="${l === "uk" ? "on" : ""}" data-action="lang" data-lang="uk">UA</button><button type="button" class="${l === "en" ? "on" : ""}" data-action="lang" data-lang="en">EN</button></div>`;
}
function changeLang(l) {
  if (l === getLang()) return;
  setLang(l);
  if (getToken()) api.social("profile_update", { lang: l }).catch(() => {}).finally(() => location.reload()); else location.reload();
}
function authCard(inner) {
  appEl.hidden = true; authEl.hidden = false;
  authEl.innerHTML = `<div class="auth-card">${langSwitch()}<div class="auth-brand"><span class="brand-mark">р.</span> Рух<span class="brand-dot">.</span></div>${inner}</div>`;
}
function stepEmail(msg = "") {
  authCard(`<h1>Вхід за e-mail</h1><p class="muted">Надішлемо код на пошту. Пароль не потрібен.</p>
    <form id="f-email"><div class="field"><label for="email">E-mail</label><input id="email" type="email" required autocomplete="email" placeholder="name@mail.com" value="${esc(state.email)}"></div>
    <p class="error-text" id="err">${esc(msg)}</p><button class="button button-primary button-block" id="go">Надіслати код</button></form>
    <p class="fine">Номер телефону можна додати пізніше в профілі.</p><p class="fine">Продовжуючи, ви погоджуєтесь із <a href="privacy.html" target="_blank" rel="noopener">політикою конфіденційності</a>.</p>`);
  $("#f-email").addEventListener("submit", async e => {
    e.preventDefault();
    const email = $("#email").value.trim().toLowerCase();
    await busy($("#go"), "Надсилаємо…", async () => {
      try { await api.requestCode(email); state.email = email; stepCode(); }
      catch (err) { $("#err").textContent = errorText(err); }
    });
  });
}
function stepCode(msg = "") {
  authCard(`<button class="link-btn" id="back" type="button">← Назад</button><h1>Введіть код</h1>
    <p class="muted">Ми надіслали 4 цифри на ${esc(state.email)}.</p>
    <form id="f-code"><div class="field"><label for="code">Код із листа</label><input id="code" class="code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="4" pattern="[0-9]{4}" required></div>
    <p class="error-text" id="err">${esc(msg)}</p><button class="button button-primary button-block" id="go">Підтвердити</button></form>
    <button class="link-btn" id="resend" type="button">Надіслати код ще раз</button>`);
  $("#code").focus();
  $("#back").onclick = () => stepEmail();
  let cool = 0, timer = null;
  const resend = $("#resend");
  const tick = () => { if (cool > 0) { resend.disabled = true; resend.textContent = `Надіслати код ще раз (${cool} с)`; cool--; } else { resend.disabled = false; resend.textContent = "Надіслати код ще раз"; clearInterval(timer); } };
  resend.onclick = async () => {
    if (cool > 0) return;
    cool = 30; tick(); timer = setInterval(tick, 1000);
    try { await api.requestCode(state.email); toast("Новий код надіслано. Використайте останній лист."); }
    catch (err) { $("#err").textContent = errorText(err); }
  };
  $("#f-code").addEventListener("submit", async e => {
    e.preventDefault();
    await busy($("#go"), "Перевіряємо…", async () => {
      try {
        const r = await api.verify(state.email, $("#code").value.trim(), localStorage.getItem("ruh-invite") || "");
        setToken(r.token); localStorage.removeItem("ruh-invite"); state.user = r.user;
        api.social("profile_update", { lang: getLang() }).catch(() => {});
        if (r.needs_profile) stepName(); else loadAndShow();
      } catch (err) { $("#err").textContent = errorText(err); }
    });
  });
}
function stepName(msg = "") {
  authCard(`<h1>Як до вас звертатись?</h1><p class="muted">Коуч звертатиметься до вас на ім’я.</p>
    <form id="f-name"><div class="field"><label for="name">Ім’я</label><input id="name" required maxlength="60" autocomplete="given-name" placeholder="Наприклад, Емілю"></div>
    <div class="field"><label for="phone">Номер телефону (необов’язково)</label><input id="phone" type="tel" autocomplete="tel" placeholder="+380 67 123 45 67"></div><p class="fine">Для майбутніх SMS-нагадувань. Зараз номер не перевіряємо.</p>
    <p class="error-text" id="err">${esc(msg)}</p><button class="button button-primary button-block" id="go">Далі</button></form>`);
  $("#name").focus();
  $("#f-name").addEventListener("submit", async e => {
    e.preventDefault();
    await busy($("#go"), "Зберігаємо…", async () => {
      try { const r = await api.updateName($("#name").value.trim()); state.user = r.user; const ph = $("#phone").value.trim(); if (ph) await api.social("profile_update", { phone: ph }); loadAndShow(); }
      catch (err) { if (err.code === "not_signed_in") stepEmail(errorText(err)); else $("#err").textContent = errorText(err); }
    });
  });
}

/* ---------- завантаження даних ---------- */
async function loadAndShow() {
  authCard(`<p class="muted">Завантажуємо…</p>`);
  try {
    const [me, t] = await Promise.all([api.me(), api.today()]);
    state.user = me.user; state.goal = t.goal; state.today = t.view;
    await loadSupport();
  } catch (err) {
    if (err.code === "not_signed_in" || !getToken()) { stepEmail(); return; }
    authCard(`<h1>Не вдалося завантажити</h1><p class="error-text">${esc(errorText(err))}</p><button class="button button-primary button-block" id="retry">Спробувати ще раз</button>`);
    $("#retry").onclick = loadAndShow; return;
  }
  if (!state.user.full_name) { stepName(); return; }
  authEl.hidden = true; appEl.hidden = false;
  render();
  if (!state.goal) openWizard();
}
async function loadSupport() {
  if (!state.goal || state.goal.status !== "active") { state.support = null; return; }
  try { const r = await api.checkState(); state.support = r.support && r.support.active ? r.support : null; } catch { state.support = null; }
}
async function refreshToday() {
  const t = await api.today();
  state.goal = t.goal; state.today = t.view; state.stats = null;
  await loadSupport(); render();
  if (state.view === "progress" && state.goal) loadStats(true);
}

/* ---------- екрани ---------- */
const dateFmt = new Intl.DateTimeFormat(getLang() === "en" ? "en-US" : "uk-UA", { weekday: "long", day: "numeric", month: "long" });
function shell(title, sub, body) { return `<div class="eyebrow">Платформа руху</div><h1 class="page-title">${title}</h1><p class="page-subtitle">${sub}</p>${body}`; }
function goalMeta(g, v) {
  const cfg = g.config || {};
  if (g.kind === "book") return (v.last_page ? `Стор. ${v.last_page}` : "Ще не починали") + (v.total_pages ? ` з ${v.total_pages}` : "");
  if ((g.kind === "practice" || g.kind === "sport") && cfg.daily_minutes) return `Ціль на день: ${cfg.daily_minutes} хв`;
  return "Щоденна ціль";
}
function todayView() {
  const g = state.goal, v = state.today, name = esc(state.user.full_name);
  let body = "";
  if (g && g.status === "paused") {
    body += `<article class="hero-card"><div class="hero-top"><span class="streak">Пауза</span><span class="tag">${KIND_TAG[g.kind] || "ЦІЛЬ"}</span></div><h2 class="goal-title">${uc(g.title)}</h2><p class="phrase">Ціль на паузі, нагадування вимкнені. Продовжимо, коли ви будете готові.</p><div class="hero-actions"><button class="button button-primary" data-action="resume">Продовжити ціль</button></div></article>`;
  } else if (g && v) {
    const pct = g.kind === "book" && v.total_pages && v.last_page ? Math.min(100, Math.round(v.last_page / v.total_pages * 100)) : 0;
    body += `<article class="hero-card"><div class="hero-top"><span class="streak">✦ Серія ${v.streak} ${v.streak === 1 ? "день" : "днів"}</span><span class="tag">${KIND_TAG[g.kind] || "ЦІЛЬ"}</span></div>
      <h2 class="goal-title">${uc(g.title)}</h2><div class="goal-meta">${esc(goalMeta(g, v))}</div>
      ${g.kind === "book" && v.total_pages ? `<div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div><div class="progress-label"><span>Твій прогрес</span><span>${pct}%</span></div>` : ""}
      <p class="phrase">${esc(v.phrase)}</p>
      <div class="hero-actions"><button class="button button-primary" data-action="checkin">${v.done_today ? "Змінити відмітку" : "Відмітити сьогодні"} <span>→</span></button><button class="button button-secondary" data-view="goals">Деталі цілі</button></div>
      ${v.done_today ? `<p class="done-note">✓ Сьогодні зроблено</p>` : ""}</article>`;
  } else {
    body += `<div class="empty-state"><div class="empty-icon">✳</div><h3>Почнімо з малого кроку</h3><p>Обери одну справу й час. Решту підкаже коуч.</p><button class="button button-primary" data-action="new-goal">Створити першу ціль</button></div>`;
  }
  return shell(`Привіт, ${name}!`, "Як рухаємось сьогодні?", body);
}
function goalsView() {
  const g = state.goal, v = state.today, sp = state.support;
  let body = `<div class="section-head"><h2>Твоя ціль</h2><button class="button button-primary small-button" data-action="new-goal" ${g ? "disabled" : ""}>+ Нова ціль</button></div>`;
  if (!g) {
    body += `<div class="empty-state"><div class="empty-icon">◎</div><h3>Поки немає цілі</h3><p>Обери одну справу й час.</p><button class="button button-primary" data-action="new-goal">Створити ціль</button></div>`;
    return shell("Твоя ціль", "Не кількість, а послідовність.", body);
  }
  const paused = g.status === "paused";
  body += `<div class="goal-row"><div class="activity-icon">◎</div><div><b>${uc(g.title)}</b><small>${esc(goalMeta(g, v || {}))} · нагадування ${esc(String(g.remind_at || "").slice(0, 5))}</small></div><span class="tag ${paused ? "" : "yellow"}">${paused ? "На паузі" : "Активна"}</span></div>`;
  if (g.why) body += `<div class="activity-row"><div><b>Навіщо це вам</b><small>${uc(g.why)}</small></div></div>`;
  if (paused) {
    body += `<div class="note-card"><b>Ціль на паузі</b><p>Нагадування вимкнено. Продовжіть, коли будете готові. Щоб почати іншу ціль, спершу закрийте цю.</p><div class="inline-actions"><button class="button button-primary small-button" data-action="resume">Продовжити ціль</button><button class="button button-outline small-button" data-action="not-fit">Ця ціль мені не підходить</button></div></div>`;
    return shell("Твоя ціль", "Не кількість, а послідовність.", body);
  }
  if (sp) {
    body += `<div class="note-card support"><b>${sp.days_left > 0 ? `Супровід коуча: ще ${sp.days_left} дн.` : "Період супроводу завершено"}</b><p>Базово 7 днів, до яких додаються пропущені (${sp.missed_days}). Коли база знову буде на місці, відкриється нова ціль.</p><div class="inline-actions"><button class="button button-primary small-button" data-action="switch-start" ${sp.can_retry ? "" : "disabled"}>Пройти перевірку ще раз</button></div>${sp.can_retry ? "" : `<small class="muted">Повторна перевірка буде доступна завтра.</small>`}</div>`;
  }
  const finished = g.kind === "book" && v && v.total_pages && v.last_page && v.last_page / v.total_pages >= 0.9;
  body += `<div class="note-card"><b>Керування ціллю</b><p>Одна ціль за раз: так ви встигаєте довести справу до кінця.</p><div class="inline-actions">${finished ? `<button class="button button-primary small-button" data-action="goal-done">Позначити досягнутою</button>` : ""}<button class="button button-secondary small-button" data-action="switch-start">Змінити ціль</button><button class="button button-outline small-button" data-action="pause">Пауза</button><button class="button button-outline small-button" data-action="not-fit">Ця ціль мені не підходить</button></div></div>`;
  return shell("Твоя ціль", "Не кількість, а послідовність.", body);
}
const MONTHS = ["Січень","Лютий","Березень","Квітень","Травень","Червень","Липень","Серпень","Вересень","Жовтень","Листопад","Грудень"];
const isoDay = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
function dailyAmounts() {
  // кількість за кожен день: сторінки (різниця між відмітками), хвилини або 1
  const g = state.goal, rows = (state.stats.recent || []).filter(r => r.done).slice().sort((a, b) => (a.day < b.day ? -1 : 1));
  const out = {}; let prev = null;
  rows.forEach(r => {
    const v = r.value || {};
    if (g.kind === "book" && v.page) { out[r.day] = prev !== null && v.page > prev ? v.page - prev : null; prev = v.page; }
    else if (v.minutes) out[r.day] = v.minutes;
    else out[r.day] = 1;
  });
  return out;
}
function calendarHtml() {
  const hits = {}; (state.stats.recent || []).forEach(r => { if (r.done) hits[r.day] = true; });
  const now = new Date(), m = state.calMonth || { y: now.getFullYear(), m: now.getMonth() };
  const first = new Date(m.y, m.m, 1), days = new Date(m.y, m.m + 1, 0).getDate(), lead = (first.getDay() + 6) % 7;
  let cells = DAYS.map(d => `<span class="dow">${d}</span>`).join("") + '<span class="blank"></span>'.repeat(lead);
  for (let i = 1; i <= days; i++) { const k = m.y + "-" + String(m.m + 1).padStart(2, "0") + "-" + String(i).padStart(2, "0"); cells += `<span class="${hits[k] ? "hit" : ""}">${i}</span>`; }
  return `<div class="section-head"><h2>${MONTHS[m.m]} ${m.y}</h2><div class="inline-actions"><button class="small-button button button-secondary" data-action="cal-prev" aria-label="Попередній місяць">‹</button><button class="small-button button button-secondary" data-action="cal-next" aria-label="Наступний місяць">›</button></div></div><div class="calendar">${cells}</div>`;
}
function barsHtml() {
  const amounts = dailyAmounts(), unit = state.goal.kind === "book" ? "сторінок" : state.goal.kind === "custom" ? "днів" : "хвилин";
  const list = []; for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const k = isoDay(d); list.push({ k, label: DAYS[(d.getDay() + 6) % 7], v: amounts[k] }); }
  const max = Math.max(1, ...list.map(x => x.v || 0));
  return `<div class="section-head"><h2>Останні 7 днів</h2><span class="muted">${unit}</span></div><div class="chart">${list.map(x => `<div class="bar-wrap"><div class="bar" style="height:${x.v ? Math.max(8, Math.round(x.v / max * 100)) : 4}%;${x.v ? "" : "opacity:.25"}"></div><small>${x.label}</small></div>`).join("")}</div>`;
}
function historyHtml() {
  const rows = (state.stats.recent || []).slice(0, 8);
  if (!rows.length) return "";
  const g = state.goal;
  return `<div class="section-head"><h2>Остання історія</h2></div>` + rows.map(r => {
    const v = r.value || {}, what = !r.done ? "Не вдалось" : v.page ? `Дочитано до стор. ${v.page}` : v.minutes ? `${v.minutes} хв` : "Зроблено";
    return `<div class="activity-row"><div class="activity-icon">${r.done ? "✓" : "–"}</div><div><b>${esc(what)}</b><small>${esc(r.day)}${r.note ? " · " + esc(r.note) : ""}</small></div><span class="tag ${r.done ? "" : "yellow"}">${r.done ? "зроблено" : "пропуск"}</span></div>`;
  }).join("");
}
function progressView() {
  const g = state.goal, v = state.today;
  if (!g || !v) return shell("Твій прогрес", "Тут з’явиться ваша статистика.", `<div class="empty-state"><p>Створіть ціль і зробіть першу відмітку.</p></div>`);
  if (!state.stats) return shell("Твій прогрес", "Кожен крок має значення.", `<div class="empty-state"><p>Завантажуємо історію…</p></div>`);
  const s = state.stats, rate = Math.round(s.done_last_30 / 30 * 100);
  return shell("Твій прогрес", "Кожен крок має значення.", `<div class="stats-grid"><div class="stat-card"><strong>${v.streak}</strong><small>Серія днів</small></div><div class="stat-card"><strong>${s.best_streak}</strong><small>Найкраща серія</small></div><div class="stat-card"><strong>${rate}%</strong><small>Виконання за 30 днів</small></div></div>
    ${calendarHtml()}${barsHtml()}${historyHtml()}`);
}
async function loadStats(force) {
  if (state.statsLoading || (!force && state.stats && Date.now() - state.statsAt < 20000)) return;
  state.statsLoading = true;
  try { const r = await api.stats(); state.stats = r.stats; state.statsAt = Date.now(); }
  catch (err) { if (err.code === "not_signed_in") { stepEmail(errorText(err)); return; } toast(errorText(err)); }
  finally { state.statsLoading = false; }
  if (state.view === "progress") render();
}
/* ---------- коуч (сценарії без AI) ---------- */
const COACH_KEY = "ruh-coach";
const coach = { msgs: (() => { try { return JSON.parse(localStorage.getItem(COACH_KEY)) || []; } catch { return []; } })(), step: null, data: {} };
const coachSave = () => localStorage.setItem(COACH_KEY, JSON.stringify(coach.msgs.slice(-40)));
const say = (text, chips) => { coach.msgs.push({ from: "coach", text, chips: chips || null }); coachSave(); };
const userSay = text => { coach.msgs.push({ from: "me", text }); coachSave(); };
function startHelp(silent) {
  coach.step = "q1"; coach.data = {};
  if (!silent) userSay("Не знаю, з чого почати");
  say("Нічого страшного, якщо ціль ще не чітка. Розкажіть: що вам найбільше хочеться змінити в житті?");
}
function proposeGoals() {
  const txt = ((coach.data.q1 || "") + " " + (coach.data.q2 || "")).toLowerCase(), min = coach.data.minutes || 20, pages = Math.max(5, Math.round(min / 2));
  const all = [
    { kind: "book", label: `Читати ${pages} сторінок щодня`, daily: pages, key: /книг|чита/ },
    { kind: "practice", label: `Вчитись ${min} хвилин на день`, minutes: min, key: /код|програм|вчи|англ|мов|курс/ },
    { kind: "sport", label: `Рух ${min} хвилин на день`, minutes: min, key: /рух|спорт|біг|зарядк|трен|ход|гуля|прогул/ },
    { kind: "custom", label: "Один маленький крок щодня", key: /$^/ },
  ];
  const opts = [...all.filter(o => o.key.test(txt)), ...all.filter(o => !o.key.test(txt))].slice(0, 3);
  coach.data.opts = opts; coach.step = "pick";
  say(`Дякую. Ось три напрями з урахуванням ваших ${min} хвилин. Оберіть один:`, opts.map(o => o.label));
}
function coachProcess(text) {
  const t = text.toLowerCase(), st = coach.step;
  if (st === "q1") { coach.data.q1 = text; coach.step = "q2"; say("Дякую, що поділилися. Що ви вже пробували, щоб це змінити?"); return; }
  if (st === "q2") { coach.data.q2 = text; coach.step = "q3"; say("Скільки часу на день ви реально можете на це виділити?", ["10 хв", "20 хв", "30 хв", "60 хв"]); return; }
  if (st === "q3") { const m = parseInt(text, 10); coach.data.minutes = m > 0 ? Math.min(m, 180) : 20; coach.step = "q4"; say("Що найчастіше заважає?", ["Немає часу", "Лінь", "Не знаю, з чого почати", "Відволікання"]); return; }
  if (st === "q4") { coach.data.obstacle = text; proposeGoals(); return; }
  if (st === "pick") {
    const o = (coach.data.opts || []).find(x => x.label === text);
    if (!o) { say("Оберіть один із трьох варіантів вище.", (coach.data.opts || []).map(x => x.label)); return; }
    coach.data.chosen = o; coach.step = "confirm";
    const n = o.kind === "book" ? o.daily + " сторінок" : (o.minutes || coach.data.minutes || 20) + " хв";
    say(`План на перший тиждень: день 1 і 2: лише 5 хвилин, щоб увійти в ритм. День 3 і 4: половина норми. З 5-го дня: повна норма (${n}). День 7: підсумок і запитання до себе: що мені допомогло? Оформимо ціль?`, ["Оформити ціль"]);
    return;
  }
  if (st === "confirm") {
    if (/оформити/.test(t)) { const o = coach.data.chosen; coach.step = null; say("Чудово. Залишилось вказати назву й час нагадування."); openWizard({ step: 2, kind: o.kind, daily: String(o.daily || 20), minutes: String(o.minutes || 20) }); return; }
    say("Натисніть «Оформити ціль», коли будете готові.", ["Оформити ціль"]); return;
  }
  if (/з чого почат|не знаю.*(почат|ціл)/.test(t)) { startHelp(true); return; }
  if (/(втом|важк|складн|лін)/.test(t)) { say("Це нормально, так буває. Зробімо крок меншим: п’ять хвилин замість повного плану. Головне, щоб день не лишився порожнім."); return; }
  if (/(пропуст|не встиг|не вийшло|забув|не зробив)/.test(t)) { say("Без докорів. Один пропущений день не ламає шлях. Завтра повертаємось із малого кроку, і це вже перемога."); return; }
  if (/(дякую|супер|клас|добре)/.test(t)) { say("Це чудово. Продовжуймо: який наступний маленький крок?"); return; }
  say(state.today && state.today.phrase ? "Я вас чую. " + state.today.phrase : "Я вас чую. Який найменший крок ви готові зробити сьогодні?");
}
function coachView() {
  if (!coach.msgs.length) say("Привіт! Я поруч, щоб допомогти рухатись маленькими кроками. Як ви сьогодні?", state.goal ? ["Важко сьогодні", "Все добре", "Пропустила день"] : ["Не знаю, з чого почати"]);
  const last = coach.msgs[coach.msgs.length - 1];
  return shell("Коуч", "Без осуду й поспіху. Просто наступний крок.", `<div class="chat" id="chat">${coach.msgs.map(m => `<div class="coach-message ${m.from === "me" ? "me" : ""}">${esc(m.text)}</div>`).join("")}</div>
    ${last.from === "coach" && last.chips ? `<div class="choice-row chat-chips">${last.chips.map(c => `<button class="choice" data-action="coach-chip" data-val="${esc(c)}">${esc(c)}</button>`).join("")}</div>` : ""}
    <form class="chat-compose" id="coach-form"><input name="t" maxlength="500" placeholder="Напишіть коучу…" autocomplete="off"><button class="button button-primary">→</button></form>
    <p class="fine">Коуч поки відповідає за готовими сценаріями. Розмова зберігається лише на цьому пристрої.</p>`);
}
function profileView() {
  const u = state.user, m = state.me, link = location.origin + location.pathname + "?invite=" + (u.invite_code || "");
  let comm = `<div class="empty-state"><p>Завантажуємо профіль…</p></div>`;
  if (m) {
    const mu = m.user, rq = (m.requests || []).length;
    comm = `<div class="profile-head"><div class="profile-avatar">${initial(u.full_name)}</div><div><h2>${uc(u.full_name)}</h2><p>@${esc(mu.handle)} · ${mu.is_private ? "приватний" : "публічний"} акаунт</p></div></div>
      ${mu.bio ? `<p>${uc(mu.bio)}</p>` : ""}
      <div class="activity-row"><div><b>Телефон</b><small>${mu.phone ? `<span translate="no">${esc(mu.phone)}</span> · не підтверджено` : "—"}</small></div></div>
      <div class="stats-grid"><div class="stat-card"><strong>${m.followers}</strong><small>Підписники</small></div><div class="stat-card"><strong>${m.following}</strong><small>Підписки</small></div><div class="stat-card"><strong>${m.posts.length}</strong><small>Дописи</small></div></div>
      <div class="inline-actions"><button class="button button-secondary small-button" data-action="edit-profile">Редагувати профіль</button>${rq ? `<button class="button button-primary small-button" data-action="requests">Запити на підписку (${rq})</button>` : ""}<button class="button button-outline small-button" data-view="progress">Мій прогрес</button></div>
      ${m.posts.length ? `<div class="section-head"><h2>Мої дописи</h2></div>` + m.posts.map(postHtml).join("") : ""}`;
  }
  return shell("Профіль", "Твій простір і твої правила.", `${comm}
    <div class="section-head"><h2>Запросити друга</h2></div>
    <div class="activity-row"><div><b style="word-break:break-all">${esc(link)}</b><small>Ваше особисте посилання-запрошення</small></div></div>
    <button class="button button-outline" data-action="copy-invite">Скопіювати посилання</button>
    <div class="section-head"><h2>Мова</h2></div>${langSwitch()}
    <div class="section-head"><h2>Відгук</h2></div><button class="button button-outline" data-action="feedback">Залишити відгук</button>
    <div class="section-head"><h2>Акаунт</h2></div>
    <div class="inline-actions"><button class="button button-outline small-button" data-action="logout">Вийти</button><a class="button button-outline small-button" href="privacy.html" target="_blank" rel="noopener">Політика конфіденційності</a><button class="button button-danger small-button" data-action="delete-account">Видалити акаунт</button></div>`);
}
function weekRail() {
  const v = state.today, dots = [];
  const names = ["Нд", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
  let count = 0;
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    let done = false;
    if (v) { const end = v.done_today ? 0 : 1, daysAgo = i; done = v.streak > 0 && daysAgo >= end && daysAgo < end + v.streak; }
    if (done) count++;
    dots.push(`<span class="${done ? "done" : ""}">${names[d.getDay()]}</span>`);
  }
  $("#week-dots").innerHTML = dots.join(""); $("#week-count").textContent = `${count}/7`;
}
function render() {
  if (!state.user) return;
  const views = { today: todayView, goals: goalsView, progress: progressView, profile: profileView, coach: coachView, feed: feedView, user: userView };
  view.innerHTML = (views[state.view] || todayView)();
  document.querySelectorAll("[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === state.view));
  $("#date-label").textContent = dateFmt.format(new Date());
  $("#side-name").textContent = state.user.full_name || "";
  document.querySelectorAll(".avatar,.top-avatar").forEach(a => (a.textContent = (state.user.full_name || "Р")[0]));
  const rc = document.querySelector(".coach-card p"); if (rc && state.today) rc.textContent = state.today.phrase;
  weekRail();
}
function navigate(v) { state.view = v; render(); if (v === "progress" && state.goal) loadStats(); if (v === "feed" && state.feed.posts === null) loadFeed(); if (v === "profile") loadMe(); window.scrollTo({ top: 0, behavior: "smooth" }); }

/* ---------- відмітка дня ---------- */
function checkinForm() {
  const g = state.goal, v = state.today, cfg = g.config || {};
  let field = "";
  if (g.kind === "book") field = `<div class="field"><label>Яку сторінку дочитали?</label><input name="page" type="number" min="1" max="100000" required value="${(v.last_page || 0) + (cfg.daily_pages || 0) || ""}"></div>`;
  else if (g.kind === "practice" || g.kind === "sport") field = `<div class="field"><label>Скільки хвилин?</label><input name="minutes" type="number" min="1" max="1440" required value="${cfg.daily_minutes || 30}"></div>`;
  openModal(`<div class="modal-head"><h2>Відмітка дня</h2><button class="close-button" data-action="close">×</button></div><p class="muted">${esc(g.title)} · сьогодні</p>
    <form id="checkin-form">${field}<div class="field"><label>Нотатка (необов’язково)</label><textarea name="note" maxlength="500" placeholder="Що вдалось сьогодні?"></textarea></div><p class="error-text" id="err"></p>
    <div class="modal-actions"><button type="button" class="button button-secondary" data-action="not-today">Сьогодні не вдалось</button><button class="button button-primary" id="save">Зберегти</button></div></form>`);
  $("#checkin-form").addEventListener("submit", async e => {
    e.preventDefault();
    const d = new FormData(e.target), value = {};
    if (d.get("page")) value.page = Number(d.get("page"));
    if (d.get("minutes")) value.minutes = Number(d.get("minutes"));
    await sendCheckin({ done: true, value, note: d.get("note") || "" }, "Чудово! Відмітку збережено.");
  });
}
async function sendCheckin(payload, okText) {
  const btn = $("#save") || { disabled: false };
  try { btn.disabled = true; await api.checkin(payload); await refreshToday(); closeModal(); toast(okText); }
  catch (err) { const el = $("#err"); if (el) el.textContent = errorText(err); if (err.code === "not_signed_in") { closeModal(); stepEmail(errorText(err)); } btn.disabled = false; }
}

/* ---------- створення цілі (майстер із 4 кроків) ---------- */
let wz = null;
function openWizard(prefill = {}) {
  wz = Object.assign({ step: 1, kind: "book", title: "", url: "", total: "380", daily: "20", minutes: "30", why: "", remind: "19:00", days: [1, 2, 3, 4, 5, 6, 7], style: "firm", error: "" }, prefill);
  renderWizard();
}
function readWizardInputs() {
  const f = $("#wz-form"); if (!f) return;
  const d = new FormData(f);
  ["title", "url", "total", "daily", "minutes", "why", "remind"].forEach(k => { if (d.has(k)) wz[k] = String(d.get(k)); });
}
function wizardValid() {
  if (wz.step === 2) {
    if (!wz.title.trim()) return "Напишіть назву.";
    if (wz.kind === "book" && (!(Number(wz.total) > 0) || !(Number(wz.daily) > 0))) return "Вкажіть, скільки сторінок усього і на день.";
    if ((wz.kind === "practice" || wz.kind === "sport") && !(Number(wz.minutes) > 0)) return "Вкажіть, скільки хвилин на день.";
  }
  if (wz.step === 4 && wz.days.length === 0) return "Оберіть хоча б один день.";
  return "";
}
function renderWizard() {
  const w = wz; let body = "";
  if (w.step === 1) body = `<h3>Що ви хочете розвивати?</h3>` + KINDS.map(([k, t, s]) => `<button type="button" class="option ${w.kind === k ? "selected" : ""}" data-action="wz-kind" data-kind="${k}"><b>${t}</b><small>${s}</small></button>`).join("") + `<button type="button" class="link-btn" data-action="wz-help">Не знаю, з чого почати</button>`;
  if (w.step === 2) {
    const t = { book: "Про вашу книгу", practice: "Що вивчаєте?", sport: "Яка активність?", custom: "Опишіть ціль" }[w.kind];
    body = `<h3>${t}</h3><div class="field"><label>Назва</label><input name="title" maxlength="200" required value="${esc(w.title)}" placeholder="${w.kind === "book" ? "Наприклад, Атомні звички" : "Наприклад, SQL"}"></div>`;
    if (w.kind === "book") body += `<div class="field"><label>Посилання на книгу (необов’язково)</label><input name="url" type="url" value="${esc(w.url)}" placeholder="https://"></div><div class="two"><div class="field"><label>Усього сторінок</label><input name="total" type="number" min="1" value="${esc(w.total)}"></div><div class="field"><label>Сторінок на день</label><input name="daily" type="number" min="1" value="${esc(w.daily)}"></div></div>`;
    if (w.kind === "practice" || w.kind === "sport") body += `<div class="field"><label>Хвилин на день</label><input name="minutes" type="number" min="1" value="${esc(w.minutes)}"></div>`;
    if (w.kind === "practice") body += `<div class="field"><label>Посилання на курс чи проєкт (необов’язково)</label><input name="url" type="url" value="${esc(w.url)}" placeholder="https://"></div>`;
  }
  if (w.step === 3) body = `<h3>Навіщо це вам?</h3><p class="muted">Ці слова коуч нагадає у складний день.</p><div class="field"><textarea name="why" maxlength="1000" placeholder="Наприклад: хочу менше сидіти в телефоні й більше розвиватись">${esc(w.why)}</textarea></div>`;
  if (w.step === 4) body = `<h3>Коли і як нагадувати?</h3><div class="field"><label>Час</label><input name="remind" type="time" value="${esc(w.remind)}" required></div>
    <label class="lbl">Дні</label><div class="choice-row">${DAYS.map((d, i) => `<button type="button" class="choice ${w.days.includes(i + 1) ? "selected" : ""}" data-action="wz-day" data-day="${i + 1}">${d}</button>`).join("")}</div>
    <label class="lbl">Сила натиску</label>${STYLES.map(([k, t, s]) => `<button type="button" class="option ${w.style === k ? "selected" : ""}" data-action="wz-style" data-style="${k}"><b>${t}</b><small>${s}</small></button>`).join("")}<p class="fine">Тихі години 22:00–08:00 діють завжди.</p>`;
  openModal(`<div class="modal-head"><h2>Нова ціль</h2><button class="close-button" data-action="close">×</button></div><p class="muted">Крок ${w.step} з 4</p>
    <form id="wz-form">${body}<p class="error-text" id="err">${esc(w.error)}</p>
    <div class="modal-actions">${w.step > 1 ? `<button type="button" class="button button-secondary" data-action="wz-back">Назад</button>` : ""}<button type="button" class="button button-primary" data-action="wz-next" id="wz-next">${w.step === 4 ? "Створити ціль" : "Далі"}</button></div></form>`);
  $("#wz-form").addEventListener("submit", e => { e.preventDefault(); wizardNext(); });
}
async function wizardNext() {
  readWizardInputs();
  const bad = wizardValid(); if (bad) { wz.error = bad; renderWizard(); return; }
  wz.error = "";
  if (wz.step < 4) { wz.step++; renderWizard(); return; }
  const config = {};
  if (wz.kind === "book") { config.total_pages = Number(wz.total); config.daily_pages = Number(wz.daily); }
  if (wz.kind === "practice" || wz.kind === "sport") config.daily_minutes = Number(wz.minutes);
  if (wz.url.trim()) config.url = wz.url.trim();
  const goal = { kind: wz.kind, title: wz.title.trim(), why: wz.why.trim(), config, nudge_style: wz.style, remind_at: wz.remind || "19:00", days_of_week: wz.days.slice().sort() };
  const btn = $("#wz-next"); btn.disabled = true; btn.textContent = "Створюємо…";
  try { await api.createGoal(goal); await refreshToday(); closeModal(); state.view = "today"; render(); toast("Ціль створено. Почнімо!"); }
  catch (err) {
    if (err.code === "not_signed_in") { closeModal(); stepEmail(errorText(err)); return; }
    wz.error = errorText(err); renderWizard();
  }
}

/* ---------- інші дії ---------- */
function editNameForm() {
  openModal(`<div class="modal-head"><h2>Ім’я</h2><button class="close-button" data-action="close">×</button></div><form id="name-form"><div class="field"><label>Як до вас звертатись</label><input name="name" required maxlength="60" value="${esc(state.user.full_name)}"></div><p class="error-text" id="err"></p>
    <div class="modal-actions"><button type="button" class="button button-secondary" data-action="close">Скасувати</button><button class="button button-primary" id="save">Зберегти</button></div></form>`);
  $("#name-form").addEventListener("submit", async e => {
    e.preventDefault();
    await busy($("#save"), "Зберігаємо…", async () => {
      try { const r = await api.updateName(new FormData(e.target).get("name").trim()); state.user = r.user; closeModal(); render(); toast("Ім’я збережено"); }
      catch (err) { $("#err").textContent = errorText(err); }
    });
  });
}
function feedbackForm() {
  openModal(`<div class="modal-head"><h2>Ваш відгук</h2><button class="close-button" data-action="close">×</button></div><p class="muted">Що додати, що прибрати, що не працює? Нам важлива кожна думка.</p>
    <form id="fb-form"><div class="choice-row" id="fb-kind"><button type="button" class="choice selected" data-kind="idea">Ідея</button><button type="button" class="choice" data-kind="bug">Помилка</button><button type="button" class="choice" data-kind="other">Інше</button></div>
    <div class="field"><textarea name="text" maxlength="2000" required minlength="3" placeholder="Напишіть своїми словами…"></textarea></div><p class="error-text" id="err"></p>
    <div class="modal-actions"><button type="button" class="button button-secondary" data-action="close">Скасувати</button><button class="button button-primary" id="save">Надіслати</button></div></form>`);
  let kind = "idea";
  document.querySelectorAll("#fb-kind .choice").forEach(b => b.addEventListener("click", () => { kind = b.dataset.kind; document.querySelectorAll("#fb-kind .choice").forEach(x => x.classList.toggle("selected", x === b)); }));
  $("#fb-form").addEventListener("submit", async e => {
    e.preventDefault();
    await busy($("#save"), "Надсилаємо…", async () => {
      try { await api.feedback({ text: new FormData(e.target).get("text").trim(), kind, page: state.view }); closeModal(); toast("Дякуємо за відгук!"); }
      catch (err) { $("#err").textContent = errorText(err); if (err.code === "not_signed_in") { closeModal(); stepEmail(errorText(err)); } }
    });
  });
}
function shiftMonth(delta) {
  const now = new Date(), m = state.calMonth || { y: now.getFullYear(), m: now.getMonth() };
  const d = new Date(m.y, m.m + delta, 1); state.calMonth = { y: d.getFullYear(), m: d.getMonth() }; render();
}
function logout() { setToken(""); Object.assign(state, { user: null, goal: null, today: null, view: "today", stats: null, calMonth: null, support: null, feed: { scope: "following", posts: null }, me: null, userView: null }); closeModal(); stepEmail(); }


/* ---------- спільнота ---------- */
const ago = iso => {
  const sec = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (sec < 60) return "щойно";
  if (sec < 3600) return Math.floor(sec / 60) + " хв";
  if (sec < 86400) return Math.floor(sec / 3600) + " год";
  return Math.floor(sec / 86400) + " дн";
};
const initial = n => esc(((n || "?").trim()[0] || "?").toUpperCase());
function socialFail(err) {
  if (err && err.code === "not_signed_in") { closeModal(); stepEmail(errorText(err)); return true; }
  toast(errorText(err)); return false;
}
function postHtml(p) {
  const a = p.author || {};
  const ach = p.kind === "achievement" && p.achievement ? `<div class="ach-card"><div class="ach-num">${esc(p.achievement.streak)}</div><div><b>${uc(p.achievement.title)}</b><small>днів поспіль</small></div></div>` : "";
  const aud = { public: "усі", followers: "підписники", me: "лише я" }[p.audience] || "";
  return `<article class="post"><div class="post-head"><button class="avatar-btn" data-action="open-user" data-handle="${esc(a.handle)}">${initial(a.full_name || a.handle)}</button><div class="post-who"><button class="link-name" data-action="open-user" data-handle="${esc(a.handle)}">${uc(a.full_name || a.handle)}</button><small>@${esc(a.handle)} · ${ago(p.created_at)} · ${aud}</small></div></div>${ach}${p.body ? `<p class="post-body">${uc(p.body)}</p>` : ""}<div class="post-actions"><button class="${p.liked ? "liked" : ""}" data-action="like" data-id="${esc(p.id)}">Подобається ${p.likes}</button><button data-action="comments" data-id="${esc(p.id)}">Коментарі ${p.comments}</button>${p.mine ? `<button data-action="post-delete" data-id="${esc(p.id)}">Видалити</button>` : `<button data-action="post-report" data-id="${esc(p.id)}">Поскаржитись</button>`}</div></article>`;
}
function allPosts() { return [].concat(state.feed.posts || [], (state.me && state.me.posts) || [], (state.userView && state.userView.data && state.userView.data.posts) || []); }
function bumpPost(id, fn) { allPosts().filter(p => p.id === id).forEach(fn); render(); }
function feedView() {
  const f = state.feed;
  const body = f.posts === null ? `<div class="empty-state"><p>Завантажуємо…</p></div>` : f.posts.length ? f.posts.map(postHtml).join("")
    : `<div class="empty-state"><div class="empty-icon">✳</div><h3>Тут поки тихо</h3><p>${f.scope === "following" ? "Підпишіться на друзів або опублікуйте свій перший допис." : "Публічних дописів поки немає."}</p></div>`;
  return shell("Стрічка", "Тут ваші друзі та їхні кроки.", `<div class="feed-bar"><div class="seg"><button class="${f.scope === "following" ? "on" : ""}" data-action="feed-scope" data-scope="following">Підписки</button><button class="${f.scope === "discover" ? "on" : ""}" data-action="feed-scope" data-scope="discover">Рекомендовані</button></div><div class="inline-actions"><button class="button button-secondary small-button" data-action="search-people">Знайти людей</button><button class="button button-primary small-button" data-action="new-post">+ Новий допис</button></div></div>${body}`);
}
async function loadFeed() {
  try { const r = await api.social("feed", { scope: state.feed.scope }); state.feed.posts = r.posts; }
  catch (e) { socialFail(e); if (state.feed.posts === null) state.feed.posts = []; }
  if (state.view === "feed") render();
}
async function loadMe() {
  try { const [p, rq] = await Promise.all([api.social("profile", {}), api.social("requests", {})]); p.requests = rq.requests; state.me = p; }
  catch (e) { socialFail(e); }
  if (state.view === "profile") render();
}
async function openUser(handle) {
  state.view = "user"; state.userView = { handle, data: null }; render(); window.scrollTo({ top: 0 });
  try { state.userView.data = await api.social("profile", { handle }); }
  catch (e) { socialFail(e); state.view = "feed"; }
  render();
}
function userView() {
  const uv = state.userView;
  if (!uv || !uv.data) return shell("Профіль", "Завантажуємо…", "");
  const d = uv.data, u = d.user, self = u.relation === "self";
  const btn = u.relation === "accepted" ? `<button class="button button-secondary" data-action="unfollow" data-id="${esc(u.id)}">Ви підписані ✓</button>`
    : u.relation === "pending" ? `<button class="button button-secondary" data-action="unfollow" data-id="${esc(u.id)}">Запит надіслано</button>`
    : `<button class="button button-primary" data-action="follow" data-id="${esc(u.id)}">Підписатись</button>`;
  return `<button class="link-btn" data-view="feed">← Назад</button>` + shell(uc(u.full_name || u.handle), "@" + esc(u.handle) + (u.is_private ? " · приватний акаунт" : " · публічний акаунт"),
    `${u.bio ? `<p>${uc(u.bio)}</p>` : ""}<div class="stats-grid"><div class="stat-card"><strong>${d.followers}</strong><small>Підписники</small></div><div class="stat-card"><strong>${d.following}</strong><small>Підписки</small></div><div class="stat-card"><strong>${d.posts.length}</strong><small>Дописи</small></div></div>
     <div class="inline-actions">${self ? "" : btn + `<button class="button button-outline small-button" data-action="user-block" data-id="${esc(u.id)}">Заблокувати</button><button class="button button-outline small-button" data-action="user-report" data-id="${esc(u.id)}">Поскаржитись</button>`}</div>
     ${d.locked ? `<div class="note-card"><b>Приватний акаунт</b><p>Підпишіться й дочекайтесь схвалення, щоб бачити дописи.</p></div>` : d.posts.length ? d.posts.map(postHtml).join("") : `<div class="empty-state"><p>Дописів поки немає.</p></div>`}`);
}
async function toggleLike(id) {
  try { const r = await api.social("like", { post_id: id }); bumpPost(id, p => { p.liked = r.liked; p.likes = r.likes; }); } catch (e) { socialFail(e); }
}
function searchModal() {
  openModal(`<div class="modal-head"><h2>Знайти людей</h2><button class="close-button" data-action="close">×</button></div><div class="field"><input id="q" placeholder="Нікнейм або ім’я" autocomplete="off" maxlength="40"></div><div id="results" class="results"><p class="muted">Введіть щонайменше 2 символи.</p></div>`);
  let t = null;
  $("#q").addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const q = $("#q") ? $("#q").value.trim() : "", box = $("#results"); if (!box) return;
      if (q.length < 2) { box.innerHTML = `<p class="muted">Введіть щонайменше 2 символи.</p>`; return; }
      try {
        const r = await api.social("search", { q });
        box.innerHTML = r.users.length ? r.users.map(u => `<button class="result-row" data-action="open-user" data-handle="${esc(u.handle)}"><span class="avatar-btn">${initial(u.full_name || u.handle)}</span><span><b>${uc(u.full_name || u.handle)}</b><small>@${esc(u.handle)}${u.is_private ? " · приватний" : ""}</small></span></button>`).join("") : `<p class="muted">Нікого не знайдено.</p>`;
      } catch (e) { socialFail(e); }
    }, 300);
  });
}
let np = null;
function newPostForm() { np = { kind: state.goal && state.today ? "achievement" : "text", audience: "followers", body: "" }; renderPost(); }
function renderPost() {
  const g = state.goal, v = state.today, canAch = !!(g && v);
  openModal(`<div class="modal-head"><h2>Новий допис</h2><button class="close-button" data-action="close">×</button></div>
    <div class="choice-row"><button type="button" class="choice ${np.kind === "achievement" ? "selected" : ""}" data-action="np-kind" data-kind="achievement" ${canAch ? "" : "disabled"}>Досягнення</button><button type="button" class="choice ${np.kind === "text" ? "selected" : ""}" data-action="np-kind" data-kind="text">Текст</button></div>
    <form id="np-form">${np.kind === "achievement" && canAch ? `<div class="ach-card big"><div class="ach-num">${v.streak}</div><div><b>${uc(g.title)}</b><small>днів поспіль</small></div></div>` : ""}
    <div class="field"><textarea name="body" maxlength="1000" ${np.kind === "text" ? "required" : ""} placeholder="${np.kind === "text" ? "Що хочете розповісти?" : "Додайте кілька слів (необов’язково)"}">${esc(np.body)}</textarea></div>
    <label class="lbl">Хто бачить</label><div class="choice-row">${[["public", "Усі"], ["followers", "Підписники"], ["me", "Лише я"]].map(([k, t]) => `<button type="button" class="choice ${np.audience === k ? "selected" : ""}" data-action="np-aud" data-aud="${k}">${t}</button>`).join("")}</div>
    <p class="error-text" id="err"></p><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close">Скасувати</button><button class="button button-primary" id="save">Опублікувати</button></div></form>`);
  $("#np-form").addEventListener("submit", async e => {
    e.preventDefault(); np.body = String(new FormData(e.target).get("body") || "").trim();
    await busy($("#save"), "Публікуємо…", async () => {
      try {
        const params = { kind: np.kind, body: np.body, audience: np.audience };
        if (np.kind === "achievement") params.achievement = { title: g.title, streak: v.streak, goal_kind: g.kind };
        await api.social("post_create", params); closeModal(); toast("Опубліковано");
        state.feed.posts = null; state.me = null;
        if (state.view === "feed") loadFeed(); else if (state.view === "profile") loadMe();
      } catch (err) { if (!socialFail(err)) $("#err").textContent = errorText(err); }
    });
  });
}
async function openComments(id) {
  openModal(`<div class="modal-head"><h2>Коментарі</h2><button class="close-button" data-action="close">×</button></div><div id="cm-list" class="results"><p class="muted">Завантажуємо…</p></div><form id="cm-form" class="chat-compose"><input name="b" maxlength="500" placeholder="Напишіть коментар…" autocomplete="off" required><button class="button button-primary">→</button></form>`);
  const load = async () => {
    try {
      const r = await api.social("comments", { post_id: id }); const box = $("#cm-list"); if (!box) return;
      box.innerHTML = r.comments.length ? r.comments.map(c => `<div class="cm"><b>${uc(c.author.full_name || c.author.handle)}</b> <small>${ago(c.created_at)}</small><p>${uc(c.body)}</p>${c.mine ? `<button class="text-button" data-action="cm-delete" data-id="${esc(c.id)}" data-post="${esc(id)}">Видалити</button>` : ""}</div>`).join("") : `<p class="muted">Коментарів поки немає.</p>`;
      bumpPost(id, p => { p.comments = r.comments.length; });
    } catch (e) { socialFail(e); }
  };
  await load();
  $("#cm-form").addEventListener("submit", async e => {
    e.preventDefault(); const b = String(new FormData(e.target).get("b") || "").trim(); if (!b) return;
    try { await api.social("comment_add", { post_id: id, body: b }); e.target.reset(); await load(); } catch (err) { socialFail(err); }
  });
}
function reportForm(target) {
  openModal(`<div class="modal-head"><h2>Скарга</h2><button class="close-button" data-action="close">×</button></div><p class="muted">Розкажіть, що не так. Скарга піде власнику проєкту.</p><form id="rp-form"><div class="field"><textarea name="r" required minlength="3" maxlength="300" placeholder="Що не так?"></textarea></div><p class="error-text" id="err"></p><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close">Скасувати</button><button class="button button-primary" id="save">Надіслати скаргу</button></div></form>`);
  $("#rp-form").addEventListener("submit", async e => {
    e.preventDefault();
    await busy($("#save"), "Надсилаємо…", async () => {
      try { await api.social("report", Object.assign({ reason: String(new FormData(e.target).get("r")).trim() }, target)); closeModal(); toast("Дякуємо. Ми розглянемо скаргу."); }
      catch (err) { if (!socialFail(err)) $("#err").textContent = errorText(err); }
    });
  });
}
function editProfileForm() {
  const u = state.me.user;
  openModal(`<div class="modal-head"><h2>Редагувати профіль</h2><button class="close-button" data-action="close">×</button></div>
    <form id="ep-form"><div class="field"><label>Ім’я</label><input name="full_name" required maxlength="60" value="${esc(u.full_name)}"></div>
    <div class="field"><label>Нікнейм (латиниця, цифри, _)</label><input name="handle" required maxlength="20" value="${esc(u.handle)}"></div>
    <div class="field"><label>Номер телефону (необов’язково)</label><input name="phone" type="tel" maxlength="20" value="${esc(u.phone || "")}" placeholder="+380 67 123 45 67"></div>
    <div class="field"><label>Про себе (до 160 символів)</label><textarea name="bio" maxlength="160">${uc(u.bio)}</textarea></div>
    <label class="check"><input type="checkbox" name="priv" ${u.is_private ? "checked" : ""}> Приватний акаунт: підписка лише за вашим схваленням</label>
    <p class="error-text" id="err"></p><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close">Скасувати</button><button class="button button-primary" id="save">Зберегти</button></div></form>`);
  $("#ep-form").addEventListener("submit", async e => {
    e.preventDefault(); const d = new FormData(e.target);
    await busy($("#save"), "Зберігаємо…", async () => {
      try {
        const r = await api.social("profile_update", { full_name: String(d.get("full_name")).trim(), handle: String(d.get("handle")).trim(), phone: String(d.get("phone") || "").trim(), bio: String(d.get("bio") || "").trim(), is_private: d.get("priv") === "on" });
        state.user.full_name = r.user.full_name; state.me = null; closeModal(); toast("Профіль збережено"); loadMe();
      } catch (err) { if (!socialFail(err)) $("#err").textContent = errorText(err); }
    });
  });
}
function requestsModal() {
  const list = (state.me && state.me.requests) || [];
  openModal(`<div class="modal-head"><h2>Запити на підписку</h2><button class="close-button" data-action="close">×</button></div><div class="results">${list.length ? list.map(u => `<div class="result-row"><span class="avatar-btn">${initial(u.full_name || u.handle)}</span><span><b>${uc(u.full_name || u.handle)}</b><small>@${esc(u.handle)}</small></span><span class="inline-actions"><button class="button button-primary small-button" data-action="req-answer" data-id="${esc(u.id)}" data-accept="1">Прийняти</button><button class="button button-outline small-button" data-action="req-answer" data-id="${esc(u.id)}" data-accept="0">Ні</button></span></div>`).join("") : `<p class="muted">Нових запитів немає.</p>`}</div>`);
}
function deleteAccountForm() {
  openModal(`<div class="modal-head"><h2>Видалити акаунт</h2><button class="close-button" data-action="close">×</button></div><p>Це назавжди видалить ваш акаунт і всі дані: цілі, відмітки, дописи, коментарі. Скасувати неможливо.</p>
    <form id="del-form"><div class="field"><label>Для підтвердження введіть слово ВИДАЛИТИ</label><input name="c" required autocomplete="off"></div><p class="error-text" id="err"></p><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close">Скасувати</button><button class="button button-danger" id="save">Видалити назавжди</button></div></form>`);
  $("#del-form").addEventListener("submit", async e => {
    e.preventDefault();
    if (String(new FormData(e.target).get("c")).trim().toUpperCase() !== "ВИДАЛИТИ") { $("#err").textContent = "Введіть слово ВИДАЛИТИ."; return; }
    await busy($("#save"), "Видаляємо…", async () => {
      try {
        await api.social("delete_account", {}); setToken(""); localStorage.removeItem(COACH_KEY); closeModal();
        Object.assign(state, { user: null, goal: null, today: null, view: "today", stats: null, support: null, feed: { scope: "following", posts: null }, me: null, userView: null });
        stepEmail("Акаунт видалено. Дякуємо, що були з нами.");
      } catch (err) { $("#err").textContent = errorText(err); }
    });
  });
}
async function socialDo(action, params, okText, after) {
  try { await api.social(action, params); if (okText) toast(okText); if (after) await after(); } catch (e) { socialFail(e); }
}

/* ---------- перевірка перед зміною цілі, пауза, закриття ---------- */
let chk = null;
async function afterGoalChange(msg) {
  await refreshToday(); closeModal();
  if (msg) toast(msg);
  if (!state.goal) openWizard();
}
async function startCheck() {
  try {
    const r = await api.checkStart();
    if (r.skip) { openModal(`<div class="modal-head"><h2>Ви майже в кінці</h2><button class="close-button" data-action="close">×</button></div><p>Ви пройшли понад 90% цієї цілі, тож перевірка не потрібна. Просто позначте її досягнутою.</p><div class="modal-actions"><button class="button button-secondary" data-action="close">Ще ні</button><button class="button button-primary" data-action="goal-done">Позначити досягнутою</button></div>`); return; }
    chk = { id: r.check_id, questions: r.questions, answers: [], i: 0 }; renderCheck();
  } catch (err) {
    if (err.code === "not_signed_in") { stepEmail(errorText(err)); return; }
    if (err.code === "try_tomorrow") { openModal(`<div class="modal-head"><h2>Сьогодні вже було</h2><button class="close-button" data-action="close">×</button></div><p>${esc(errorText(err))} Продовжуйте крок за кроком, коуч поруч.</p><div class="modal-actions"><button class="button button-primary" data-action="close">Зрозуміло</button></div>`); return; }
    toast(errorText(err));
  }
}
function renderCheck() {
  const c = chk, q = c.questions[c.i];
  openModal(`<div class="modal-head"><h2>Перевірка перед зміною</h2><button class="close-button" data-action="close">×</button></div><p class="muted">Запитання ${c.i + 1} з 5. Це не іспит, а спосіб зупинитись і подумати. Відповідайте своїми словами.</p>
    <div class="progress-track"><div class="progress-fill" style="width:${c.i / 5 * 100}%"></div></div>
    <form id="chk-form"><div class="field"><label>${esc(q)}</label><textarea name="a" maxlength="1000" required placeholder="Не менше 20 символів">${esc(c.answers[c.i] || "")}</textarea></div><p class="error-text" id="err"></p>
    <div class="modal-actions">${c.i > 0 ? `<button type="button" class="button button-secondary" data-action="chk-back">Назад</button>` : ""}<button class="button button-primary" id="chk-next">${c.i === 4 ? "Надіслати" : "Далі"}</button></div></form>`);
  $("#chk-form").addEventListener("submit", async e => {
    e.preventDefault(); c.answers[c.i] = new FormData(e.target).get("a").trim();
    if (c.i < 4) { c.i++; renderCheck(); return; }
    const btn = $("#chk-next"); btn.disabled = true; btn.textContent = "Перевіряємо…";
    try {
      const r = await api.checkAnswer(c.id, c.answers); chk = null;
      if (r.passed) {
        await refreshToday();
        openModal(`<div class="modal-head"><h2>Ви справді це пройшли</h2><button class="close-button" data-action="close">×</button></div><p>Достатньо змістовних відповідей: ${r.meaningful} із 5. Тепер можна обрати новий напрям.</p><div class="modal-actions"><button class="button button-primary" data-action="new-goal">Створити нову ціль</button></div>`);
      } else {
        await loadSupport(); render();
        const s = r.support || {};
        openModal(`<div class="modal-head"><h2>Давайте закінчимо розпочате</h2><button class="close-button" data-action="close">×</button></div><p>Схоже, ви ще не дійшли до кінця: змістовних відповідей ${r.meaningful} із 5. Це не провал, просто ще трохи пройти.</p>${s.active ? `<p class="muted">Коуч поруч: ще ${s.days_left} дн. (7 днів плюс ${s.missed_days} пропущених). Повторна перевірка буде доступна завтра.</p>` : ""}<div class="modal-actions"><button class="button button-primary" data-action="close">Продовжити</button><button class="button button-secondary" data-action="pause">Пауза</button><button class="button button-outline" data-action="not-fit">Ця ціль мені не підходить</button></div>`);
      }
    } catch (err) {
      if (err.code === "not_signed_in") { closeModal(); stepEmail(errorText(err)); return; }
      btn.disabled = false; btn.textContent = "Надіслати"; $("#err").textContent = errorText(err);
    }
  });
}
function notFitForm() {
  openModal(`<div class="modal-head"><h2>Ця ціль мені не підходить</h2><button class="close-button" data-action="close">×</button></div><p class="muted">Це чесний вихід. Напишіть одним реченням, чому, і коуч врахує це.</p>
    <form id="nf-form"><div class="field"><textarea name="r" required minlength="3" maxlength="300" placeholder="Наприклад: книга виявилась не про те, що мені потрібно"></textarea></div><p class="error-text" id="err"></p>
    <div class="modal-actions"><button type="button" class="button button-secondary" data-action="close">Скасувати</button><button class="button button-primary" id="save">Закрити ціль</button></div></form>`);
  $("#nf-form").addEventListener("submit", async e => {
    e.preventDefault();
    await busy($("#save"), "Зберігаємо…", async () => {
      try { await api.goalStatus("not_fit", new FormData(e.target).get("r").trim()); await afterGoalChange("Ціль закрито. Оберімо нову."); }
      catch (err) { $("#err").textContent = errorText(err); }
    });
  });
}
async function goalAction(action, okText) {
  try { await api.goalStatus(action); await afterGoalChange(okText); }
  catch (err) { if (err.code === "not_signed_in") { stepEmail(errorText(err)); return; } toast(errorText(err)); }
}
document.addEventListener("submit", e => {
  if (e.target.id !== "coach-form") return;
  e.preventDefault();
  const input = e.target.elements.t, text = input.value.trim(); if (!text) return;
  userSay(text); coachProcess(text); render();
  const chat = $("#chat"); if (chat) chat.lastElementChild && chat.lastElementChild.scrollIntoView({ block: "end" });
});

document.addEventListener("click", e => {
  const nav = e.target.closest("[data-view]");
  if (nav) { navigate(nav.dataset.view); return; }
  const b = e.target.closest("[data-action]"); if (!b || b.disabled) return;
  switch (b.dataset.action) {
    case "new-goal": openWizard(); break;
    case "checkin": checkinForm(); break;
    case "not-today": sendCheckin({ done: false, value: {} }, "Нічого страшного. Завтра продовжимо."); break;
    case "close": closeModal(); break;
    case "lang": changeLang(b.dataset.lang); break;
    case "feedback": feedbackForm(); break;
    case "cal-prev": shiftMonth(-1); break;
    case "cal-next": shiftMonth(1); break;
    case "edit-name": editNameForm(); break;
    case "logout": logout(); break;
    case "copy-invite": navigator.clipboard.writeText(location.origin + location.pathname + "?invite=" + (state.user.invite_code || "")).then(() => toast("Посилання скопійовано"), () => toast("Не вдалося скопіювати")); break;
    case "switch-info-old": openModal(`<div class="modal-head"><h2>Змінити ціль</h2><button class="close-button" data-action="close">×</button></div><p>Перед зміною цілі коуч ставитиме кілька запитань про пройдене, щоб ви не кидали розпочате на першій спокусі. Ця перевірка з’явиться в наступній версії.</p><div class="modal-actions"><button class="button button-primary" data-action="close">Зрозуміло</button></div>`); break;
    case "wz-kind": readWizardInputs(); wz.kind = b.dataset.kind; renderWizard(); break;
    case "wz-day": { readWizardInputs(); const d = Number(b.dataset.day); wz.days = wz.days.includes(d) ? wz.days.filter(x => x !== d) : [...wz.days, d]; renderWizard(); break; }
    case "wz-style": readWizardInputs(); wz.style = b.dataset.style; renderWizard(); break;
    case "feed-scope": state.feed.scope = b.dataset.scope; state.feed.posts = null; render(); loadFeed(); break;
    case "search-people": searchModal(); break;
    case "new-post": newPostForm(); break;
    case "np-kind": { const f = $("#np-form"); if (f) np.body = String(new FormData(f).get("body") || ""); np.kind = b.dataset.kind; renderPost(); break; }
    case "np-aud": { const f = $("#np-form"); if (f) np.body = String(new FormData(f).get("body") || ""); np.audience = b.dataset.aud; renderPost(); break; }
    case "open-user": closeModal(); openUser(b.dataset.handle); break;
    case "like": toggleLike(b.dataset.id); break;
    case "comments": openComments(b.dataset.id); break;
    case "cm-delete": socialDo("comment_delete", { comment_id: b.dataset.id }, null, () => openComments(b.dataset.post)); break;
    case "post-delete": if (confirm(tr("Видалити цей допис?"))) socialDo("post_delete", { post_id: b.dataset.id }, "Допис видалено", async () => { state.feed.posts = null; state.me = null; if (state.view === "feed") loadFeed(); else if (state.view === "profile") loadMe(); else if (state.userView) openUser(state.userView.handle); }); break;
    case "post-report": reportForm({ post_id: b.dataset.id }); break;
    case "user-report": reportForm({ user_id: b.dataset.id }); break;
    case "user-block": if (confirm(tr("Заблокувати цю людину? Ви більше не бачитимете одне одного."))) socialDo("block", { user_id: b.dataset.id }, "Заблоковано", async () => { state.feed.posts = null; navigate("feed"); }); break;
    case "follow": socialDo("follow", { user_id: b.dataset.id }, null, () => openUser(state.userView.handle)); break;
    case "unfollow": socialDo("unfollow", { user_id: b.dataset.id }, null, () => openUser(state.userView.handle)); break;
    case "edit-profile": if (state.me) editProfileForm(); break;
    case "requests": requestsModal(); break;
    case "req-answer": socialDo("request_answer", { user_id: b.dataset.id, accept: b.dataset.accept === "1" }, null, async () => { state.me = null; await loadMe(); requestsModal(); }); break;
    case "delete-account": deleteAccountForm(); break;
    case "wz-next": wizardNext(); break;
    case "wz-help": closeModal(); startHelp(); navigate("coach"); break;
    case "switch-start": closeModal(); startCheck(); break;
    case "chk-back": { const f = $("#chk-form"); if (f && chk) chk.answers[chk.i] = new FormData(f).get("a").trim(); chk.i--; renderCheck(); break; }
    case "pause": closeModal(); goalAction("pause", "Ціль на паузі."); break;
    case "resume": goalAction("resume", "Продовжуємо!"); break;
    case "goal-done": closeModal(); goalAction("done", "Вітаємо з досягненням!"); break;
    case "not-fit": closeModal(); notFitForm(); break;
    case "coach-chip": { const v = b.dataset.val; userSay(v); coachProcess(v); render(); break; }
    case "wz-back": readWizardInputs(); wz.step--; wz.error = ""; renderWizard(); break;
  }
});

/* ---------- старт ---------- */
(function init() {
  installDom();
  const invite = new URLSearchParams(location.search).get("invite");
  if (invite) { if (!getToken()) localStorage.setItem("ruh-invite", invite.toUpperCase().replace(/[^A-Z0-9]/g, "")); history.replaceState(null, "", location.pathname); }
  if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
  if (getToken()) loadAndShow(); else stepEmail();
})();
