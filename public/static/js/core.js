/* Selomukti — shared client core (digunakan semua halaman) */
const API = "/api";

const el = (id) => document.getElementById(id);
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

let user = null;

function restoreUser() {
  try {
    const u = localStorage.getItem("selomukti_user");
    if (u && !user) user = JSON.parse(u);
  } catch (e) {}
}

function isLoggedIn() {
  restoreUser();
  return !!user;
}

function requireAuth() {
  if (!isLoggedIn()) {
    location.href = "/index.html";
    return false;
  }
  return true;
}

function logout() {
  user = null;
  localStorage.removeItem("selomukti_user");
  localStorage.removeItem("selomukti_token");
  location.href = "/index.html";
}

async function api(path, opts = {}) {
  restoreUser();
  const headers = { "Content-Type": "application/json", ...opts.headers };
  if (user && user.token) headers["Authorization"] = "Bearer " + user.token;
  else if (user) headers["Authorization"] = "Bearer " + user.id;
  const res = await fetch(API + path, { ...opts, headers });
  let text = "";
  try { text = await res.text(); } catch (e) {}
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
  if (!res.ok) {
    if (res.status === 401) { logout(); throw new Error("Sesi habis, login ulang"); }
    const msg = (data && data.error) ||
      (typeof text === "string" && text.slice(0, 200)) ||
      "Gagal " + res.status;
    throw new Error(msg);
  }
  return data;
}

function showErr(id, msg) {
  const e = el(id);
  if (!e) return;
  e.textContent = msg;
  e.style.display = msg ? "block" : "none";
  e.style.color = msg ? "#dc2626" : "";
  e.style.font = "14px var(--font)";
  e.style.marginBottom = msg ? "12px" : "0";
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function fmtDateID(iso, withTime = false) {
  if (!iso) return "-";
  const opts = { day: "numeric", month: "short", year: "numeric" };
  if (withTime) { opts.hour = "2-digit"; opts.minute = "2-digit"; }
  return new Intl.DateTimeFormat("id-ID", opts).format(new Date(iso));
}

const roleMap = { admin: "admin", desainer: "Desainer/CS", produksi: "Produksi" };
function roleLabel(role) { return roleMap[role] || role; }
function isProduksi() { return user && user.role === "produksi"; }

/* Shell: update header pill/avatar + highlight active nav-item */
function renderShell() {
  restoreUser();
  const pill = el("appRolePill");
  const avatar = el("appAvatar");
  if (user) {
    if (avatar) avatar.textContent = user.username.charAt(0).toUpperCase();
    if (pill) pill.textContent = roleLabel(user.role);
  }
  const path = location.pathname.replace(/\.html$/, "");
  $$(".nav-item[data-sec]").forEach(n => {
    const sec = n.dataset.sec;
    const targetPath = path === "" || path === "/" ? "/dashboard" : path;
    const isActive = (sec === "secDashboard" && (targetPath === "/dashboard" || targetPath === "")) ||
                     (sec === "secAntrean" && targetPath === "/produksi");
    n.classList.toggle("active", isActive);
  });
}
