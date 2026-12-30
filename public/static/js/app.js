/* Selomukti Digital Printing — SPA client (tanpa framework) */
const API = "/api";
let user = null;

const el = (id) => document.getElementById(id);
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

async function api(path, opts = {}) {
  const headers = { "Content-Type": "application/json", ...opts.headers };
  if (user) headers["Authorization"] = "Bearer " + user.id; // sederhana, bukan JWT
  const res = await fetch(API + path, { ...opts, headers });
  let data = null;
  try { data = await res.json(); } catch (e) { data = { text: await res.text() }; }
  if (!res.ok) throw new Error(data.error || "Gagal " + res.status);
  return data;
}

function showErr(id, msg) {
  const e = el(id);
  if (!e) return;
  e.textContent = msg;
  e.style.display = msg ? "block" : "none";
}

function nav(sectionId) {
  $$(".nav-item").forEach(n => n.classList.remove("active"));
  $$(".section").forEach(s => s.classList.remove("active"));
  el(sectionId).classList.add("active");
  const btn = document.querySelector(`[data-sec="${sectionId}"]`);
  if (btn) btn.classList.add("active");
  el("appUser").textContent = user ? (user.username + " · " + user.role) : "";
}

// ---------- Login ----------
async function renderLogin() {
  nav("secLogin");
  el("loginForm").onsubmit = async (ev) => {
    ev.preventDefault();
    showErr("loginErr", "");
    const btn = $("button[type=submit]", el("loginForm"));
    btn.disabled = true;
    try {
      const d = await api("/login", {
        method: "POST",
        body: JSON.stringify({
          username: el("loginUser").value,
          password: el("loginPass").value
        })
      });
      user = d.user;
      localStorage.setItem("selomukti_user", JSON.stringify(user));
      renderDashboard();
    } catch (e) {
      showErr("loginErr", e.message);
    } finally {
      btn.disabled = false;
    }
  };
  // role chips
  $$(".login-role label").forEach(l => {
    l.onclick = () => {
      $$(".login-role label").forEach(x => x.classList.remove("role-active"));
      l.classList.add("role-active");
    };
  });
}

// ---------- Dashboard ----------
async function renderDashboard() {
  nav("secDashboard");
  try {
    const s = await api("/dashboard/stats");
    el("statTotal").textContent = s.total_pesanan;
    el("statPelanggan").textContent = s.total_pelanggan;
    el("statNilai").textContent = "Rp " + Number(s.total_nilai || 0).toLocaleString("id-ID");
    const t01 = s.by_status.find(r => r.status_alur === "01")?.n || 0;
    const t02 = s.by_status.find(r => r.status_alur === "02")?.n || 0;
    const t03 = s.by_status.find(r => r.status_alur === "03")?.n || 0;
    el("stat01").textContent = t01;
    el("stat02").textContent = t02;
    el("stat03").textContent = t03;
  } catch (e) {
    el("statTotal").textContent = "–";
    el("statPelanggan").textContent = "–";
    el("statNilai").textContent = "–";
  }
  await renderPesananTable("tblDashboard", s ? null : null);
  loadPesanan("tblDashboardRows");
}

// ---------- Pelanggan ----------
async function renderPelanggan() {
  nav("secPelanggan");
  await loadPelanggan();
  el("formPelanggan").onsubmit = async (ev) => {
    ev.preventDefault();
    showErr("pelangganErr", "");
    try {
      await api("/pelanggan", {
        method: "POST",
        body: JSON.stringify({
          nama: el("pNama").value,
          alamat: el("pAlamat").value,
          no_telp: el("pTelp").value
        })
      });
      el("formPelanggan").reset();
      await loadPelanggan();
    } catch (e) { showErr("pelangganErr", e.message); }
  };
}

async function loadPelanggan() {
  try {
    const rows = await api("/pelanggan");
    const t = el("tblPelangganRows");
    t.innerHTML = "";
    if (!rows.length) { t.innerHTML = `<tr><td colspan="4" class="empty">Belum ada pelanggan</td></tr>`; return; }
    rows.forEach(r => {
      t.innerHTML += `<tr>
        <td>${esc(r.nama)}</td>
        <td>${esc(r.alamat || "-")}</td>
        <td>${esc(r.no_telp || "-")}</td>
        <td><button class="btn small danger" onclick="hapusPelanggan('${r.id}')">Hapus</button></td>
      </tr>`;
    });
  } catch (e) { console.error(e); }
}

async function hapusPelanggan(id) {
  if (!confirm("Hapus pelanggan ini?")) return;
  try {
    await api("/pelanggan/" + id, { method: "DELETE" }); // tidak ada handler, coba
    await loadPelanggan();
  } catch (e) { alert("Hapus via API belum tersedia: " + e.message); }
}

// ---------- Pesanan ----------
async function renderPesanan() {
  nav("secPesanan");
  el("formPesanan").reset();
  el("pNomor").value = "ORM-" + new Date().toISOString().slice(0,10).replace(/-/g,"") + "-" + Math.random().toString(36).slice(2,6).toUpperCase();
  await loadPesanan("tblPesananRows");
  el("formPesanan").onsubmit = async (ev) => {
    ev.preventDefault();
    showErr("pesananErr", "");
    try {
      await api("/pesanan", {
        method: "POST",
        body: JSON.stringify({
          nomor_pesanan: el("pNomor").value,
          nama_pelanggan: el("pCust").value,
          jenis_layanan: el("pLayanan").value,
          ukuran: el("pUkuran").value,
          jumlah: el("pJumlah").value,
          harga_total: el("pHarga").value,
          prioritas: el("pPrioritas").value,
          status_alur: el("pStatus").value,
          deadline: el("pDeadline").value || null
        })
      });
      el("formPesanan").reset();
      el("pNomor").value = "ORM-" + new Date().toISOString().slice(0,10).replace(/-/g,"") + "-" + Math.random().toString(36).slice(2,6).toUpperCase();
      await loadPesanan("tblPesananRows");
      renderDashboard();
    } catch (e) { showErr("pesananErr", e.message); }
  };
}

async function loadPesanan(tableId, statusFilter) {
  try {
    let url = "/pesanan";
    if (statusFilter) url += "?status_alur=" + encodeURIComponent(statusFilter);
    const rows = await api(url);
    const t = el(tableId);
    t.innerHTML = "";
    if (!rows.length) { t.innerHTML = `<tr><td colspan="9" class="empty">Belum ada pesanan</td></tr>`; return; }
    const stepLabel = { "01": "01 Belum diproses", "02": "02 Sedang dikerjakan", "03": "03 Telah selesai" };
    rows.forEach(r => {
      t.innerHTML += `<tr>
        <td><b>${esc(r.nomor_pesanan)}</b><br><small style="color:#666">${esc(r.nama_pelanggan)}</small></td>
        <td>${esc(r.jenis_layanan || "-")}</td>
        <td>${esc(r.ukuran || "-")}</td>
        <td>${r.jumlah || 0}</td>
        <td>Rp ${Number(r.harga_total || 0).toLocaleString("id-ID")}</td>
        <td><span class="badge badge-${r.prioritas}">${esc(r.prioritas)}</span></td>
        <td><span class="badge badge-${r.status_alur}">${stepLabel[r.status_alur] || r.status_alur}</span></td>
        <td>${r.deadline || "-"}</td>
        <td>
          <button class="btn small primary" onclick="editPesanan('${r.id}')">Ubah</button>
          ${user.role === "admin" ? `<button class="btn small danger" onclick="hapusPesanan('${r.id}')">Hapus</button>` : ""}
        </td>
      </tr>`;
    });
  } catch (e) { console.error(e); }
}

async function editPesanan(id) {
  try {
    const r = await api("/pesanan/" + id);
    el("eId").value = r.id;
    el("eNomor").value = r.nomor_pesanan;
    el("eCust").value = r.nama_pelanggan;
    el("eLayanan").value = r.jenis_layanan || "";
    el("eUkuran").value = r.ukuran || "";
    el("eJumlah").value = r.jumlah || "";
    el("eHarga").value = r.harga_total || "";
    el("ePrioritas").value = r.prioritas || "normal";
    el("eStatus").value = r.status_alur || "01";
    el("eDeadline").value = r.deadline || "";
    el("eCatatan").value = (r.catatan || "");
    el("editModal").classList.remove("hidden");
  } catch (e) { alert("Gagal muat pesanan: " + e.message); }
}
el("closeEdit").onclick = () => el("editModal").classList.add("hidden");
el("formEdit").onsubmit = async (ev) => {
  ev.preventDefault();
  try {
    await api("/pesanan/" + el("eId").value, {
      method: "PATCH",
      body: JSON.stringify({
        nomor_pesanan: el("eNomor").value,
        nama_pelanggan: el("eCust").value,
        jenis_layanan: el("eLayanan").value,
        ukuran: el("eUkuran").value,
        jumlah: el("eJumlah").value,
        harga_total: el("eHarga").value,
        prioritas: el("ePrioritas").value,
        status_alur: el("eStatus").value,
        deadline: el("eDeadline").value || null
      })
    });
    el("editModal").classList.add("hidden");
    await loadPesanan("tblPesananRows");
    await loadPesanan("tblDashboardRows");
    renderDashboard();
  } catch (e) { alert("Gagal simpan: " + e.message); }
};
async function hapusPesanan(id) {
  if (!confirm("Hapus pesanan ini?")) return;
  // tidak ada handler DELETE di API, beri tahu
  alert("Hapus pesanan belum tersedia di API (hanya admin via DB langsung).");
}

// ---------- Produksi ----------
async function renderProduksi() {
  nav("secProduksi");
  await loadProduksi();
}
async function loadProduksi() {
  try {
    const rows = await api("/produksi");
    const t = el("tblProduksiRows");
    t.innerHTML = "";
    if (!rows.length) { t.innerHTML = `<tr><td colspan="9" class="empty">Belum ada catatan produksi</td></tr>`; return; }
    const stepLabel = { "01": "01 Belum diproses", "02": "02 Sedang dikerjakan", "03": "03 Telah selesai" };
    rows.forEach(r => {
      t.innerHTML += `<tr>
        <td><b>${esc(r.nomor_pesanan)}</b><br><small>${esc(r.nama_pelanggan)}</small></td>
        <td>${esc(r.jenis_layanan || "-")}</td>
        <td>${esc(r.ukuran || "-")}</td>
        <td>Rp ${Number(r.harga_total || 0).toLocaleString("id-ID")}</td>
        <td><span class="badge badge-${r.status_alur}">${stepLabel[r.status_alur]}</span></td>
        <td><span class="badge badge-${r.current_step}">${stepLabel[r.current_step]}</span></td>
        <td>${esc(r.catatan || "-")}</td>
        <td>${r.updated_at || "-"}</td>
        <td>
          <select class="input-group input" onchange="setStep('${r.pesanan_id}', this.value)" style="padding:6px 8px;font-size:12px;border-radius:6px;border:1px solid #cbd5e1;">
            <option value="01" ${r.current_step==="01"?"selected":""}>01 Belum diproses</option>
            <option value="02" ${r.current_step==="02"?"selected":""}>02 Sedang dikerjakan</option>
            <option value="03" ${r.current_step==="03"?"selected":""}>03 Telah selesai</option>
          </select>
        </td>
      </tr>`;
    });
  } catch (e) { console.error(e); }
}
async function setStep(pesananId, step) {
  try {
    await api("/pesanan/" + pesananId, { method: "PATCH", body: JSON.stringify({ status_alur: step }) });
    await api("/produksi/" + pesananId, { method: "PATCH", body: JSON.stringify({ current_step: step }) });
    await loadProduksi();
    await loadPesanan("tblPesananRows");
    await loadPesanan("tblDashboardRows");
    renderDashboard();
  } catch (e) { alert("Gagal update langkah: " + e.message); }
}

// ---------- util ----------
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }

// ---------- router ----------
function route() {
  const hash = location.hash.replace(/^#\/?/, "") || "login";
  if (!user && hash !== "login") { location.hash = "#login"; return; }
  if (user && hash === "login") { renderDashboard(); return; }
  if (hash === "login") renderLogin();
  else if (hash === "dashboard") renderDashboard();
  else if (hash === "pelanggan") renderPelanggan();
  else if (hash === "pesanan") renderPesanan();
  else if (hash === "produksi") renderProduksi();
  else renderDashboard();
}

window.addEventListener("hashchange", route);
window.addEventListener("DOMContentLoaded", () => {
  const saved = localStorage.getItem("selomukti_user");
  if (saved) { try { user = JSON.parse(saved); } catch (e) {} }
  route();
});
el("btnLogout").onclick = () => { user = null; localStorage.removeItem("selomukti_user"); location.hash = "#login"; };
