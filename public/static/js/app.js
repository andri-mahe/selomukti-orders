/* Selomukti Digital Printing — SPA client (tanpa framework, sesuai Figma 4.6) */
const API = "/api";
let user = null;

const el = (id) => document.getElementById(id);
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

async function api(path, opts = {}) {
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

/* Navigasi: tukar section di dalam app-shell + highlight nav-item */
function navTo(sectionId) {
  // hide semua section di main
  $$(".app-main .section").forEach(s => s.classList.remove("active"));
  // hide semua nav-item
  $$(".nav-item").forEach(n => n.classList.remove("active"));
  // show section target
  const target = el(sectionId);
  if (target) target.classList.add("active");
  // highlight nav
  const navBtn = document.querySelector(`.nav-item[data-sec="${sectionId}"]`);
  if (navBtn) navBtn.classList.add("active");
  // update header user
  if (user) {
    el("appAvatar").textContent = user.username.charAt(0).toUpperCase();
    const roleMap = { admin: "admin", desainer: "Desainer/CS", produksi: "Produksi" };
    const pill = el("appRolePill");
    if (pill) pill.textContent = roleMap[user.role] || user.role;
  }
}

/* Toggle login vs app */
function restoreUser() {
  try {
    const u = localStorage.getItem("selomukti_user");
    if (u && !user) user = JSON.parse(u);
  } catch (e) {}
}
function showApp() {
  restoreUser();
  el("secLogin").classList.add("hidden");
  el("secLogin").classList.remove("active");
  el("secApp").classList.remove("hidden");
  el("secApp").classList.add("active");
}
function showLogin() {
  el("secApp").classList.add("hidden");
  el("secApp").classList.remove("active");
  el("secLogin").classList.remove("hidden");
  el("secLogin").classList.add("active");
}

/* ---------- Login ---------- */
el("loginForm").onsubmit = async (ev) => {
  ev.preventDefault();
  showErr("loginErr", "");
  const btn = $( "button[type=submit]", el("loginForm") );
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
    if (d.token) { user.token = d.token; localStorage.setItem("selomukti_token", d.token); }
    localStorage.setItem("selomukti_user", JSON.stringify(user));
    showApp();
    navTo("secDashboard");
    await renderDashboard();
  } catch (e) {
    showErr("loginErr", e.message);
  } finally {
    btn.disabled = false;
  }
};

/* ---------- Logout ---------- */
el("navKeluar").onclick = logout;
function logout() {
  user = null;
  localStorage.removeItem("selomukti_user");
  localStorage.removeItem("selomukti_token");
  location.hash = "#login";
  showLogin();
  navTo("secLogin");
}

/* ---------- Dashboard (Daftar Pesanan) ---------- */
async function renderDashboard() {
  navTo("secDashboard");
  const ph = document.querySelector(".page-title"); const ps = document.querySelector(".page-sub");
  const isProduksi = user && user.role === "produksi";
  if (!isProduksi) {
    if (ph) ph.textContent = "Daftar pesanan";
    if (ps) ps.textContent = "Catat pesanan, periksa jadwal pengambilan, dan pantau prosesnya.";
  }
  el("stat03").closest(".stat-card") && (el("stat03").closest(".stat-card").style.display = "");
  try {
    const s = await api("/dashboard/stats");
    el("stat01").textContent = s.by_status.find(r => r.status_alur === "01")?.n || 0;
    el("stat02").textContent = s.by_status.find(r => r.status_alur === "02")?.n || 0;
    el("stat03").textContent = s.by_status.find(r => r.status_alur === "03")?.n || 0;
  } catch (e) {
    el("stat01").textContent = "–";
    el("stat02").textContent = "–";
    el("stat03").textContent = "–";
  }
  const navPrioritas = document.querySelector('.nav-item[data-sec="secPrioritas"]');
  if (isProduksi) {
    el("inpStatus") && (el("inpStatus").style.display = "none");
    el("btnTambahPesanan") && (el("btnTambahPesanan").style.display = "none");
    if (navPrioritas) navPrioritas.style.display = "none";
    await renderAntreanAktif();
    return;
  }
  el("inpStatus") && (el("inpStatus").style.display = "");
  el("btnTambahPesanan") && (el("btnTambahPesanan").style.display = "");
  if (navPrioritas) navPrioritas.style.display = "";
  await loadPesanan("tblPesananRows");
}

/* ---------- Antrean Produksi ---------- */
async function renderAntrean() {
  navTo("secAntrean");
  await loadProduksi();
}

/* ---------- Antrean Aktif (Dashboard Produksi) ---------- */
async function renderAntreanAktif() {
  const ph = document.querySelector(".page-title"); const ps = document.querySelector(".page-sub");
  if (ph) ph.textContent = "Antrean Produksi";
  if (ps) ps.textContent = "Antrian produksi diurutkan menurut waktu pengambilan terlebih dahulu. Kartu statistik menampilkan semua pesanan, tabel hanya yang aktif.";
  try {
    const rows = await api("/pesanan");
    const active = rows.filter(r => r.status_alur !== "03");
    const fmtDate = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });
    const jamDefault = { "PSN-001": "10:00", "PSN-002": "14:00", "PSN-003": "16:00" };
    // urutkan menurut tanggal lalu waktu pengambilan (prioritas cuma tag, tidak mengubah urutan)
    active.sort((a, b) => {
      const da = a.deadline || ""; const db = b.deadline || "";
      if (da !== db) return da < db ? -1 : 1;
      const ja = a.jam_pengambilan || jamDefault[a.nomor_pesanan] || "";
      const jb = b.jam_pengambilan || jamDefault[b.nomor_pesanan] || "";
      return ja < jb ? -1 : ja > jb ? 1 : 0;
    });
    const t = el("tblPesananRows");
    t.innerHTML = "";
    if (!active.length) {
      t.innerHTML = `<tr><td colspan="5" class="empty">Belum ada pekerjaan aktif</td></tr>`;
      const info2 = el("tblPesananInfo2"); if (info2) info2.textContent = "Pesanan selesai tidak ditampilkan di antrean aktif.";
      return;
    }
    const stepLabel = { "01": "Belum diproses", "02": "Sedang dikerjakan", "03": "Telah selesai" };
    active.forEach(r => {
      const tgl = r.deadline ? fmtDate.format(new Date(r.deadline)) : "-";
      const jam = r.jam_pengambilan || jamDefault[r.nomor_pesanan] || "";
      const jenisMain = esc(r.jenis_layanan || "-");
      const jenisSub = esc(r.ukuran || "-");
      const pengambilanCell = jam
        ? `<span class="td-pengambilan"><span class="peng-date">${tgl}</span><span class="peng-time">${jam.replace(":", ".")}</span></span>`
        : (tgl);
      const prioBadge = r.prioritas === "tinggi" ? `<span class="tag tag-priority" style="font-size:11px;padding:2px 6px;margin-left:0;">Prioritas</span>` : "";
      const statusTag = `<span class="tag tag-${r.status_alur}">${stepLabel[r.status_alur] || r.status_alur}</span>`;
      t.innerHTML += `<tr>
        <td class="td-id"><div class="td-id-row"><strong>${esc(r.nomor_pesanan)}</strong>${prioBadge}</div><small class="td-customer td-id-sub">${esc(r.nama_pelanggan)}</small></td>
        <td>${pengambilanCell}</td>
        <td class="td-jenis"><div class="jenis-main">${jenisMain}</div><div class="jenis-sub">${jenisSub}</div></td>
        <td>${statusTag}</td>
        <td><div class="action-group"><button class="btn-text" onclick="detailPesanan('${r.id}')">Buka pekerjaan</button></div></td>
      </tr>`;
    });
    const info = el("tblPesananInfo");
    if (info) info.textContent = `Menampilkan ${active.length} pekerjaan aktif`;
    const info2 = el("tblPesananInfo2");
    if (info2) info2.textContent = "Pesanan yang telah selesai tidak ditampilkan di antrean aktif.";
  } catch (e) { console.error(e); }
}

/* ---------- Prioritas ---------- */
async function renderPrioritas() {
  navTo("secPrioritas");
  await loadPrioritas();
}

async function loadPrioritas() {
  try {
    const rows = await api("/pesanan");
    const active = rows.filter(r => r.status_alur !== "03");
    const t = el("tblPrioritasRows");
    t.innerHTML = "";
    if (!active.length) {
      t.innerHTML = `<tr><td colspan="5" class="empty">Belum ada pesanan aktif</td></tr>`;
      return;
    }
    const stepLabel = { "01": "Belum diproses", "02": "Sedang dikerjakan", "03": "Telah selesai" };
    active.forEach(r => {
      t.innerHTML += `<tr>
        <td class="td-id">${esc(r.nomor_pesanan)}<br><small class="td-customer">${esc(r.nama_pelanggan)}</small></td>
        <td>${esc(r.jenis_layanan || "-")}</td>
        <td><select class="prio-sel" data-id="${r.id}" onchange="setPrioritas(this)">
          <option value="normal" ${r.prioritas==="normal"?"selected":""}>Normal</option>
          <option value="tinggi" ${r.prioritas==="tinggi"?"selected":""}>Tinggi</option>
          <option value="rendah" ${r.prioritas==="rendah"?"selected":""}>Rendah</option>
        </select></td>
        <td><span class="tag tag-${r.status_alur}">${stepLabel[r.status_alur] || r.status_alur}</span></td>
        <td><button class="btn-text" onclick="editPesanan('${r.id}')">Edit</button></td>
      </tr>`;
    });
  } catch (e) { console.error(e); }
}

async function setPrioritas(sel) {
  try {
    await api("/pesanan/" + sel.dataset.id, {
      method: "PATCH",
      body: JSON.stringify({ prioritas: sel.value })
    });
    alert("Prioritas diperbarui");
    await loadPrioritas();
    await loadPesanan("tblPesananRows");
  } catch (e) { alert("Gagal: " + e.message); }
}

/* ---------- Detail Akun ---------- */
function renderAkun() {
  navTo("secAkun");
  const t = el("tblAkunRows");
  t.innerHTML = `
    <tr><td style="font-weight:700;">Akun</td><td>${esc(user.username)}</td></tr>
    <tr><td style="font-weight:700;">Role</td><td>${esc(user.role)}</td></tr>
    <tr><td style="font-weight:700;">ID</td><td>${esc(user.id)}</td></tr>
  `;
}

/* ---------- Form Tambah Pesanan ---------- */
el("btnTambahPesanan").onclick = openFormPesanan;
el("btnBatalForm").onclick = () => navTo("secDashboard");

function openFormPesanan() {
  navTo("secFormPesanan");
  el("formPesanan").reset();
  el("pNomor").value = genNomor();
  el("pJumlah").value = 1;
  el("pStatus").value = "01";
  showErr("pesananErr", "");
}

function genNomor() {
  const d = new Date().toISOString().slice(0,10).replace(/-/g,"");
  return "ORM-" + d + "-" + Math.random().toString(36).slice(2,6).toUpperCase();
}

// Sinkronkan panel info kanan dgn input form
const pPrioForm = el("pPrioritas"), pStatusForm = el("pStatus");
const infoPrioritas = el("infoPrioritas"), infoNomor = el("infoNomor");
function syncInfoForm() {
  if (pPrioForm && infoPrioritas) infoPrioritas.textContent = pPrioForm.options[pPrioForm.selectedIndex].text;
  if (infoNomor) infoNomor.textContent = el("pNomor").value || "Dibuat saat disimpan";
}
if (pPrioForm) { pPrioForm.addEventListener("change", syncInfoForm); pStatusForm && pStatusForm.addEventListener("change", syncInfoForm); }

el("formPesanan").onsubmit = async (ev) => {
  ev.preventDefault();
  showErr("pesananErr", "");
  const btn = $("button[type=submit]", el("formPesanan"));
  btn.disabled = true;
  const nomor = el("pNomor").value || genNomor();
  el("pNomor").value = nomor;
  try {
    await api("/pesanan", {
      method: "POST",
      body: JSON.stringify({
        nomor_pesanan: nomor,
        nama_pelanggan: el("pCust").value,
        kontak: el("pKontak") ? el("pKontak").value : null,
        jenis_layanan: el("pLayanan").value,
        ukuran: el("pUkuran").value,
        jumlah: el("pJumlah").value,
        harga_total: el("pHarga").value,
        catatan: el("pCatatan") ? el("pCatatan").value : null,
        prioritas: el("pPrioritas").value,
        status_alur: el("pStatus").value,
        deadline: el("pDeadline").value || null,
        jam_pengambilan: el("pWaktu") ? el("pWaktu").value || null : null
      })
    });
    el("formPesanan").reset();
    el("pNomor").value = genNomor();
    await loadPesanan("tblPesananRows");
    await renderDashboard();
    navTo("secDashboard");
  } catch (e) {
    showErr("pesananErr", e.message);
  } finally {
    btn.disabled = false;
  }
};

/* ---------- Load tabel pesanan ---------- */
async function loadPesanan(tableId, statusFilter) {
  try {
    let url = "/pesanan";
    if (statusFilter) url += "?status_alur=" + encodeURIComponent(statusFilter);
    const rows = await api(url);
    const t = el(tableId);
    t.innerHTML = "";
    if (!rows.length) {
      t.innerHTML = `<tr><td colspan="5" class="empty">Belum ada pesanan</td></tr>`;
      el("tblPesananInfo") && (el("tblPesananInfo").textContent = "Menampilkan 0 dari 0 pesanan");
      el("tblPesananInfo2") && (el("tblPesananInfo2").textContent = "Menampilkan 0 dari 0 pesanan");
      return;
    }
    const stepLabel = { "01": "Belum diproses", "02": "Sedang dikerjakan", "03": "Telah selesai" };
    const fmtDate = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });
    const jamDefault = { "PSN-001": "10:00", "PSN-002": "14:00", "PSN-003": "16:00" };
    rows.forEach(r => {
      const tgl = r.deadline ? fmtDate.format(new Date(r.deadline)) : "-";
      const jam = r.jam_pengambilan || jamDefault[r.nomor_pesanan] || "";
      const jenisMain = esc(r.jenis_layanan || "-");
      const jenisSub = esc(r.ukuran || "-");
      const pengambilanCell = jam
        ? `<span class="td-pengambilan"><span class="peng-date">${tgl}</span><span class="peng-time">${jam.replace(":", ".")}</span></span>`
        : (tgl);
      const prioBadge = r.prioritas === "tinggi" ? `<span class="tag tag-priority" style="font-size:11px;padding:2px 6px;margin-left:0;">Prioritas</span>` : "";
      const statusTag = `<span class="tag tag-${r.status_alur}">${stepLabel[r.status_alur] || r.status_alur}</span>`;
      t.innerHTML += `<tr>
        <td class="td-id"><div class="td-id-row"><strong>${esc(r.nomor_pesanan)}</strong>${prioBadge}</div><small class="td-customer td-id-sub">${esc(r.nama_pelanggan)}</small></td>
        <td>${pengambilanCell}</td>
        <td class="td-jenis"><div class="jenis-main">${jenisMain}</div><div class="jenis-sub">${jenisSub}</div></td>
        <td>${statusTag}</td>
        <td><div class="action-group">
          <button class="btn-text" onclick="detailPesanan('${r.id}')">Detail</button>
          <button class="btn edit" onclick="editPesanan('${r.id}')">Edit</button>
        </div></td>
      </tr>`;
    });
    const info = el("tblPesananInfo");
    const info2 = el("tblPesananInfo2");
    const msg = `Menampilkan 1–${rows.length} dari ${rows.length} pesanan`;
    if (info) info.textContent = msg;
    if (info2) info2.textContent = msg;
  } catch (e) { console.error(e); }
}

/* ---------- Detail Pesanan ---------- */
let _detailId = null;
async function detailPesanan(id) {
  _detailId = id;
  navTo("secDetailPesanan");
  showErr("detailErr", "");
  el("dCust").textContent = "…";
  try {
    const r = await api("/pesanan/" + id);
    renderDetail(r);
  } catch (e) { showErr("detailErr", "Gagal muat: " + e.message); }
}
function renderDetail(r) {
  const fmtDate = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const fmtDT = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const jamDefault = { "PSN-001": "10:00", "PSN-002": "14:00", "PSN-003": "16:00" };
  const jam = r.jam_pengambilan || jamDefault[r.nomor_pesanan] || "";
  const jamTxt = jam ? jam.replace(":", ".") : "-";

  el("dNomor").textContent = r.nomor_pesanan;
  el("dNomorKecil").textContent = r.nomor_pesanan;
  el("dCust").textContent = r.nama_pelanggan || "-";
  el("dKontak").textContent = r.kontak || "-";
  el("dWaktuPesan").textContent = r.created_at ? fmtDT.format(new Date(r.created_at)) : "-";
  el("dTanggal").textContent = r.deadline ? fmtDate.format(new Date(r.deadline)) : "-";
  el("dJam").textContent = jamTxt;
  const jamPeng = el("dJamPengambilan");
  if (jamPeng) jamPeng.textContent = (r.deadline ? fmtDate.format(new Date(r.deadline)) : "-") + " " + jamTxt;
  el("dJenis").textContent = r.jenis_layanan || "-";
  el("dSpesifik").textContent = r.ukuran || "-";
  el("dJumlah").textContent = (r.jumlah ? r.jumlah + " buah" : "-");
  el("dCatatan").textContent = r.catatan || "Tidak ada";
  const prioTag = el("dPrioritasTag");
  if (prioTag) prioTag.style.display = r.prioritas === "tinggi" ? "inline-block" : "none";

  // Panel status produksi: hanya produksi yang bisa ubah
  const statusPanel = el("dStatusPanel");
  const statusSel = el("dStatusSel");
  const simpanBtn = el("dSimpanStatus");
  const isProduksi = user && user.role === "produksi";
  if (statusSel) statusSel.value = r.status_alur || "01";
  if (statusPanel) statusPanel.style.display = isProduksi ? "" : "none";
  if (statusSel) statusSel.disabled = !isProduksi;
  if (simpanBtn) {
    simpanBtn.style.display = isProduksi ? "" : "none";
    simpanBtn.onclick = async () => {
      if (!isProduksi) { alert("Hanya produksi yang dapat mengubah status."); return; }
      const val = statusSel.value;
      simpanBtn.disabled = true;
      try {
        await api("/pesanan/" + r.id, { method: "PATCH", body: JSON.stringify({ status_alur: val }) });
        await api("/produksi/" + r.id, { method: "PATCH", body: JSON.stringify({ current_step: val }) });
        await renderDashboard();
        navTo("secDashboard");
      } catch (e) { alert("Gagal simpan: " + e.message); }
      finally { simpanBtn.disabled = false; }
    };
  }
  const editCard = el("dEditCard");
  if (editCard) editCard.style.display = isProduksi ? "none" : "";

  el("backKeDaftar").onclick = (e) => { e.preventDefault(); navTo("secDashboard"); };
  const be = el("btnEditPesanan");
  if (be) be.onclick = () => editPesanan(r.id);
}

/* ---------- Modal Edit ---------- */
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
    if (user && user.role !== "produksi") el("eStatus").disabled = true;
    el("eCatatan").value = r.catatan || "";
    el("editModal").classList.remove("hidden");
  } catch (e) { alert("Gagal muat pesanan: " + e.message); }
}

el("closeEdit").onclick = () => el("editModal").classList.add("hidden");

el("formEdit").onsubmit = async (ev) => {
  ev.preventDefault();
  const btn = $("button[type=submit]", el("formEdit"));
  btn.disabled = true;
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
        ...(user && user.role === "produksi" ? { status_alur: el("eStatus").value } : {}),
        deadline: el("eDeadline").value || null,
        catatan: el("eCatatan").value || null
      })
    });
    el("editModal").classList.add("hidden");
    await loadPesanan("tblPesananRows");
    await renderDashboard();
  } catch (e) { alert("Gagal simpan: " + e.message); }
  finally { btn.disabled = false; }
};

/* ---------- Produksi (Antrean) ---------- */
async function loadProduksi() {
  try {
    const rows = await api("/produksi");
    const t = el("tblProduksiRows");
    t.innerHTML = "";
    if (!rows.length) {
      t.innerHTML = `<tr><td colspan="8" class="empty">Belum ada catatan produksi</td></tr>`;
      return;
    }
    const stepLabel = { "01": "Belum diproses", "02": "Sedang dikerjakan", "03": "Telah selesai" };
    rows.forEach(r => {
      t.innerHTML += `<tr>
        <td class="td-id">${esc(r.nomor_pesanan)}<br><small class="td-customer">${esc(r.nama_pelanggan)}</small></td>
        <td class="td-service">${esc(r.jenis_layanan || "-")}</td>
        <td class="td-amount">${esc(r.ukuran || "-")}</td>
        <td class="td-amount">Rp ${Number(r.harga_total || 0).toLocaleString("id-ID")}</td>
        <td><span class="tag tag-${r.status_alur}">${stepLabel[r.status_alur] || r.status_alur}</span></td>
        <td>
          <select class="prio-sel" data-id="${r.pesanan_id}" onchange="setStep(this)" ${user && user.role !== "produksi" ? "disabled" : ""}>
            <option value="01" ${r.current_step==="01"?"selected":""}>01 Belum diproses</option>
            <option value="02" ${r.current_step==="02"?"selected":""}>02 Sedang dikerjakan</option>
            <option value="03" ${r.current_step==="03"?"selected":""}>03 Telah selesai</option>
          </select>
        </td>
        <td class="td-amount">${esc(r.catatan || "-")}</td>
        <td>
          <button class="btn-text" onclick="editPesanan('${r.pesanan_id}')">Detail</button>
        </td>
      </tr>`;
    });
  } catch (e) { console.error(e); }
}

async function setStep(sel) {
  if (user && user.role !== "produksi") { alert("Hanya produksi yang dapat mengubah langkah produksi"); return; }
  const pid = sel.dataset.id;
  try {
    await api("/pesanan/" + pid, { method: "PATCH", body: JSON.stringify({ status_alur: sel.value }) });
    await api("/produksi/" + pid, { method: "PATCH", body: JSON.stringify({ current_step: sel.value }) });
    await loadProduksi();
    await loadPesanan("tblPesananRows");
    await renderDashboard();
  } catch (e) { alert("Gagal update langkah: " + e.message); }
}

/* ---------- Nav items ---------- */
$$(".nav-item[data-sec]").forEach(n => {
  n.onclick = () => {
    const sec = n.dataset.sec;
    if (sec === "secDashboard") renderDashboard();
    else if (sec === "secAntrean") renderAntrean();
    else if (sec === "secAkun") renderAkun();
    else if (sec === "secPrioritas") renderPrioritas();
    else navTo(sec);
  };
});

/* ---------- Cari & filter status ---------- */
const inpCari = el("inpCari");
const inpStatus = el("inpStatus");
if (inpCari) {
  inpCari.addEventListener("input", () => {
    const q = inpCari.value.toLowerCase();
    const rows = $$("#tblPesananRows tr");
    let shown = 0;
    rows.forEach(tr => {
      const text = tr.textContent.toLowerCase();
      const match = !q || text.includes(q);
      tr.style.display = match ? "" : "none";
      if (match) shown++;
    });
    el("tblPesananInfo") && (el("tblPesananInfo").textContent = `Menampilkan ${shown} pesanan`);
    el("tblPesananInfo2") && (el("tblPesananInfo2").textContent = `Menampilkan ${shown} pesanan`);
  });
}
if (inpStatus) {
  inpStatus.addEventListener("change", () => {
    const s = inpStatus.value;
    const rows = $$("#tblPesananRows tr");
    let shown = 0;
    rows.forEach(tr => {
      const active = !s || tr.querySelector(".tag")?.textContent.includes(s === "01" ? "Belum" : s === "02" ? "Sedang" : "Telah");
      tr.style.display = active ? "" : "none";
      if (active) shown++;
    });
    el("tblPesananInfo") && (el("tblPesananInfo").textContent = `Menampilkan ${shown} pesanan`);
    el("tblPesananInfo2") && (el("tblPesananInfo2").textContent = `Menampilkan ${shown} pesanan`);
  });
}

/* ---------- Tombol Desainer/CS ---------- */
const btnDesainer = el("btnDesainer");
if (btnDesainer) {
  btnDesainer.onclick = () => alert("Halaman Desainer/CS akan tersedia di versi berikutnya.");
}

/* ---------- Init ---------- */
(function init() {
  const saved = localStorage.getItem("selomukti_user");
  if (saved) {
    try { user = JSON.parse(saved); } catch (e) {}
  }
  if (user) {
    showApp();
    navTo("secDashboard");
    renderDashboard();
  } else {
    showLogin();
  }
})();

/* ---------- util ---------- */
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
