import { API } from "./config.js";
import { tr, getLang } from "./i18n.js";

const KEY = "ruh-token";
export const getToken = () => localStorage.getItem(KEY) || "";
export const setToken = t => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY));

async function call(path, { method = "GET", body, auth = true } = {}) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (auth && getToken()) headers["Authorization"] = "Bearer " + getToken();
  let res;
  try {
    res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw { code: "network" };
  }
  let data = null;
  try { data = await res.json(); } catch { /* порожня відповідь */ }
  if (!res.ok || !data || data.ok === false) {
    if (res.status === 401 && auth) setToken("");
    throw { code: (data && data.error) || "server_error", status: res.status, data };
  }
  return data;
}

export const api = {
  requestCode: email => call("/auth/request-code", { method: "POST", body: { email, lang: getLang() }, auth: false }),
  verify: (email, code, invite) => call("/auth/verify", { method: "POST", body: { email, code, invite }, auth: false }),
  me: () => call("/me"),
  updateName: full_name => call("/me/update", { method: "POST", body: { full_name } }),
  today: () => call("/today"),
  createGoal: goal => call("/goals/create", { method: "POST", body: goal }),
  checkin: payload => call("/checkin", { method: "POST", body: payload }),
  stats: () => call("/stats"),
  social: (action, params = {}) => call("/social", { method: "POST", body: { action, params } }),
  checkStart: () => call("/goals/check/start", { method: "POST", body: {} }),
  checkAnswer: (check_id, answers) => call("/goals/check/answer", { method: "POST", body: { check_id, answers } }),
  checkState: () => call("/goals/check/state"),
  goalStatus: (action, reason) => call("/goals/status", { method: "POST", body: { action, reason } }),
  feedback: payload => call("/feedback", { method: "POST", body: payload }),
};

export function errorText(e) { return tr(errorTextUk(e)); }
function errorTextUk(e) {
  switch (e && e.code) {
    case "network": return "Немає зв’язку з сервером. Перевірте інтернет і спробуйте ще раз.";
    case "invalid_email": return "Перевірте e-mail: він має бути у форматі name@mail.com.";
    case "bad_input": return "Перевірте введені дані.";
    case "too_many_requests": return "Забагато кодів за годину. Спробуйте трохи пізніше.";
    case "wrong_code": {
      const n = e.data && e.data.attempts_left;
      return "Неправильний код." + (typeof n === "number" ? " Лишилось спроб: " + n + "." : "");
    }
    case "invalid_or_expired": return "Код недійсний або прострочений. Надішліть новий.";
    case "not_signed_in": return "Сесія закінчилась. Увійдіть знову.";
    case "active_goal_exists": return "У вас уже є активна ціль. Спершу завершимо її.";
    case "bad_phone": return "Телефон у форматі +380XXXXXXXXX.";
    case "phone_taken": return "Цей номер уже використовується.";
    case "bad_handle": return "Нікнейм: від 3 до 20 символів, лише латиниця, цифри та _.";
    case "handle_taken": return "Цей нікнейм уже зайнятий.";
    case "not_found": return "Не знайдено.";
    case "too_many_posts": return "Забагато дописів за добу. Спробуйте завтра.";
    case "too_many_comments": return "Забагато коментарів за годину. Спробуйте пізніше.";
    case "try_tomorrow": return "Сьогодні перевірку вже було. Спробувати ще раз можна завтра.";
    case "not_finished": return "Ціль ще не завершена: для цього потрібно дійти хоча б до 90%.";
    case "no_active_goal": return "Спершу створіть ціль.";
    default: return "Щось пішло не так. Спробуйте ще раз.";
  }
}
