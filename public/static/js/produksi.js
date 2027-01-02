/* Produksi page — Antrean Produksi */
requireAuth();
renderShell();

/* ---------- Nav items ---------- */
$$(".nav-item[data-sec]").forEach(n => {
  n.onclick = () => {
    const sec = n.dataset.sec;
    if (sec === "secAntrean") renderAntrean();
    else if (sec === "secRiwayat") renderRiwayat();
    else if (sec === "secAkun") renderAkun();
  };
});

/* ---------- Logout ---------- */
el("navKeluar").onclick = logout;

/* ---------- Detail pesanan -> halaman terpisah ---------- */
function detailPesanan(id) {
  location.href = "/detail-pesanan.html?id=" + id;
}

/* ---------- Antrean Produksi (main view) ---------- */
async function renderAntrean() {
  $$(".app-main .section").forEach(s => s.classList.remove("active"));
  el("secAntrean").classList.add("active");
  $$(".nav-item").forEach(n => n.classList.remove("active"));
  const navAntrean = document.querySelector('.nav-item[data-sec="secAntrean"]');
  if (navAntrean) navAntrean.classList.add("active");

  const ph = document.querySelector(".page-title"); const ps = document.querySelector(".page-sub");
  if (ph) ph.textContent = "Antrean Produksi";
  if (ps) ps.textContent = "Antrian produksi diurutkan menurut waktu pengambilan terlebih dahulu. Kartu statistik menampilkan semua pesanan, tabel hanya yang aktif.";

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
    const t = el("tblPesananRows");
    t.innerHTML = "";
    if (!active.length) {
      t.innerHTML = `<tr><td colspan="5" class="empty">Belum ada pekerjaan aktif</td></tr>`;
      const info2 = el("tblPesananInfo2"); if (info2) info2.textContent = "Pesanan selesai tidak ditampilkan di antrean aktif.";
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
        <td><div class="action-group"><button class="btn-text" onclick="detailPesanan('${r.id}')">Buka pekerjaan</button></div></td>
      </tr>`;
    });
    const info2 = el("tblPesananInfo2");
    if (info2) info2.textContent = "Pesanan yang telah selesai tidak ditampilkan di antrean aktif.";
  } catch (e) { console.error(e); }
}

/* ---------- Riwayat Pekerjaan (selesai) ---------- */
async function renderRiwayat() {
  $$(".app-main .section").forEach(s => s.classList.remove("active"));
  el("secRiwayat").classList.add("active");
  $$(".nav-item").forEach(n => n.classList.remove("active"));
  const navRiwayat = document.querySelector('.nav-item[data-sec="secRiwayat"]');
  if (navRiwayat) navRiwayat.classList.add("active");

  try {
    const rows = await api("/pesanan");
    const selesai = rows.filter(r => r.status_alur === "03");
    const fmtDate = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });
    const jamDefault = { "PSN-001": "10:00", "PSN-002": "14:00", "PSN-003": "16:00" };
    const t = el("tblRiwayatRows");
    t.innerHTML = "";
    if (!selesai.length) {
      t.innerHTML = `<tr><td colspan="5" class="empty">Belum ada pekerjaan selesai</td></tr>`;
      el("tblRiwayatInfo").textContent = "Pesanan yang masih aktif tidak ditampilkan di riwayat.";
      return;
    }
    const stepLabel = { "03": "Telah selesai" };
    selesai.forEach(r => {
      const tgl = r.deadline ? fmtDate.format(new Date(r.deadline)) : "-";
      const jam = r.jam_pengambilan || jamDefault[r.nomor_pesanan] || "";
      const jenisMain = esc(r.jenis_layanan || "-");
      const jenisSub = esc(r.ukuran || "-");
      const waktuCell = jam
        ? `<span class="td-pengambilan"><span class="peng-date">${tgl}</span><span class="peng-time">${jam.replace(":", ".")}</span></span>`
        : (tgl);
      const prioBadge = r.prioritas === "tinggi" ? `<span class="tag tag-priority" style="font-size:11px;padding:2px 6px;margin-left:0;">Prioritas</span>` : "";
      t.innerHTML += `<tr>
        <td class="td-id"><div class="td-id-row"><strong>${esc(r.nomor_pesanan)}</strong>${prioBadge}</div><small class="td-customer td-id-sub">${esc(r.nama_pelanggan)}</small></td>
        <td>${waktuCell}</td>
        <td class="td-jenis"><div class="jenis-main">${jenisMain}</div><div class="jenis-sub">${jenisSub}</div></td>
        <td>${waktuCell ? "" : "-"}</td>
        <td><div class="action-group"><button class="btn-text" onclick="detailPesanan('${r.id}')">Detail</button></div></td>
      </tr>`;
    });
    el("tblRiwayatInfo").textContent = "Pesanan yang masih aktif tidak ditampilkan di riwayat.";
  } catch (e) { console.error(e); }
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

/* ---------- Init ---------- */
renderAntrean();
