/* Dashboard page — Admin & Desainer/CS */
requireAuth();
renderShell();

/* ---------- Nav items (within this page) ---------- */
$$(".nav-item[data-sec]").forEach(n => {
  n.onclick = () => {
    const sec = n.dataset.sec;
    if (sec === "secDashboard") renderDashboard();
    else if (sec === "secAntrean") renderAntrean();
    else if (sec === "secAkun") renderAkun();
    else if (sec === "secPrioritas") renderPrioritas();
  };
});

/* ---------- Antrean Produksi (read-only) ---------- */
async function renderAntrean() {
  $$(".app-main .section").forEach(s => s.classList.remove("active"));
  el("secAntrean").classList.add("active");
  $$(".nav-item").forEach(n => n.classList.remove("active"));
  const navAntrean = document.querySelector('.nav-item[data-sec="secAntrean"]');
  if (navAntrean) navAntrean.classList.add("active");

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
  await loadAntreanAktif();
}

async function loadAntreanAktif() {
  try {
    const rows = await api("/pesanan");
    const active = rows.filter(r => r.status_alur !== "03");
    const fmtDate = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });
    const jamDefault = { "PSN-001": "10:00", "PSN-002": "14:00", "PSN-003": "16:00" };
    active.sort((a, b) => {
      const da = a.deadline || ""; const db = b.deadline || "";
      if (da !== db) return da < db ? -1 : 1;
      const ja = a.jam_pengambilan || jamDefault[a.nomor_pesanan] || "";
      const jb = b.jam_pengambilan || jamDefault[b.nomor_pesanan] || "";
      return ja < jb ? -1 : ja > jb ? 1 : 0;
    });
    const t = el("tblAntreanRows");
    t.innerHTML = "";
    if (!active.length) {
      t.innerHTML = `<tr><td colspan="5" class="empty">Belum ada pekerjaan aktif</td></tr>`;
      el("tblAntreanInfo").textContent = "Pesanan selesai tidak ditampilkan di antrean aktif.";
      return;
    }
    const stepLabel = { "01": "belum diproses", "02": "sedang dikerjakan", "03": "telah selesai" };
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
        <td><div class="action-group"><button class="btn-text" onclick="detailPesanan('${r.id}')">Detail</button></div></td>
      </tr>`;
    });
    el("tblAntreanInfo").textContent = "Pesanan yang telah selesai tidak ditampilkan di antrean aktif.";
  } catch (e) { console.error(e); }
}

/* ---------- Logout ---------- */
el("navKeluar").onclick = logout;

/* ---------- Tambah pesanan -> halaman terpisah ---------- */
el("btnTambahPesanan").onclick = () => { location.href = "/form-tambah.html"; };

/* ---------- Detail pesanan -> halaman terpisah ---------- */
function detailPesanan(id) {
  location.href = "/detail-pesanan.html?id=" + id;
}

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
    const stepLabel = { "01": "belum diproses", "02": "sedang dikerjakan", "03": "telah selesai" };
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
        <td><button class="btn-text" onclick="detailPesanan('${r.id}')">Edit</button></td>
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
    const stepLabel = { "01": "belum diproses", "02": "sedang dikerjakan", "03": "telah selesai" };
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
          <button class="btn edit" onclick="detailPesanan('${r.id}')">Edit</button>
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
