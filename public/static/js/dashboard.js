/* Dashboard page — Admin & Desainer/CS */
requireAuth();
renderShell();

/* ---------- Nav items (within this page) ---------- */
$$(".nav-item[data-sec]").forEach(n => {
  n.onclick = () => {
    const sec = n.dataset.sec;
    if (sec === "secDashboard") renderDashboard();
    else if (sec === "secAkun") renderAkun();
    else if (sec === "secPrioritas") renderPrioritas();
  };
});

/* ---------- Logout ---------- */
el("navKeluar").onclick = logout;

/* ---------- Dashboard (Daftar Pesanan) ---------- */
async function renderDashboard() {
  $$(".app-main .section").forEach(s => s.classList.remove("active"));
  el("secDashboard").classList.add("active");
  $$(".nav-item").forEach(n => n.classList.remove("active"));
  const navDash = document.querySelector('.nav-item[data-sec="secDashboard"]');
  if (navDash) navDash.classList.add("active");

  const ph = document.querySelector(".page-title"); const ps = document.querySelector(".page-sub");
  if (ph) ph.textContent = "Daftar pesanan";
  if (ps) ps.textContent = "Catat pesanan, periksa jadwal pengambilan, dan pantau prosesnya.";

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
  await loadPesanan("tblPesananRows");
}

/* ---------- Antrean (view-only read, redirect note) ---------- */
async function renderAntrean() {
  $$(".app-main .section").forEach(s => s.classList.remove("active"));
  el("secAntrean").classList.add("active");
  await loadPesanan("tblPesananRows");
}

/* ---------- Prioritas ---------- */
async function renderPrioritas() {
  $$(".app-main .section").forEach(s => s.classList.remove("active"));
  el("secPrioritas").classList.add("active");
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
  $$(".app-main .section").forEach(s => s.classList.remove("active"));
  el("secAkun").classList.add("active");
  const t = el("tblAkunRows");
  t.innerHTML = `
    <tr><td style="font-weight:700;">Akun</td><td>${esc(user.username)}</td></tr>
    <tr><td style="font-weight:700;">Role</td><td>${esc(user.role)}</td></tr>
    <tr><td style="font-weight:700;">ID</td><td>${esc(user.id)}</td></tr>
  `;
}

/* ---------- Form Tambah Pesanan ---------- */
el("btnTambahPesanan").onclick = openFormPesanan;
el("btnBatalForm").onclick = () => renderDashboard();

function openFormPesanan() {
  $$(".app-main .section").forEach(s => s.classList.remove("active"));
  el("secFormPesanan").classList.add("active");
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
    renderDashboard();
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
  $$(".app-main .section").forEach(s => s.classList.remove("active"));
  el("secDetailPesanan").classList.add("active");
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
  const jamPeng = el("dJamPengambilan");
  if (jamPeng) jamPeng.textContent = (r.deadline ? fmtDate.format(new Date(r.deadline)) : "-") + " " + jamTxt;
  el("dJenis").textContent = r.jenis_layanan || "-";
  el("dSpesifik").textContent = r.ukuran || "-";
  el("dJumlah").textContent = (r.jumlah ? r.jumlah + " buah" : "-");
  el("dCatatan").textContent = r.catatan || "Tidak ada";
  const prioTag = el("dPrioritasTag");
  if (prioTag) prioTag.style.display = r.prioritas === "tinggi" ? "inline-block" : "none";

  const isProduksi = user && user.role === "produksi";
  const statusPanel = el("dStatusPanel");
  const statusSel = el("dStatusSel");
  const simpanBtn = el("dSimpanStatus");
  const editCard = el("dEditCard");

  // Non-produksi (admin/desainer): hanya Edit pesanan, tidak ada panel status
  if (statusPanel) statusPanel.style.display = "none";
  if (editCard) editCard.style.display = "";

  el("backKeDaftar").onclick = (e) => { e.preventDefault(); renderDashboard(); };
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
    renderDashboard();
  } catch (e) { alert("Gagal simpan: " + e.message); }
  finally { btn.disabled = false; }
};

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

/* ---------- Init ---------- */
renderDashboard();
