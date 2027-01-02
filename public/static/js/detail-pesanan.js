/* Detail Pemantauan Pesanan page */
requireAuth();
renderShell();

el("navKeluar").onclick = logout;

/* ---------- Nav ---------- */
$$(".nav-item[data-sec]").forEach(n => {
  n.onclick = () => {
    const sec = n.dataset.sec;
    const toProduksi = user && user.role === "produksi";
    if (sec === "secAntrean") location.href = toProduksi ? "/produksi.html" : "/dashboard.html";
    else if (sec === "secAkun") location.href = toProduksi ? "/produksi.html" : "/dashboard.html";
    else location.href = toProduksi ? "/produksi.html" : "/dashboard.html";
  };
});

/* ---------- Ambil id dari URL ---------- */
const params = new URLSearchParams(location.search);
const orderId = params.get("id");

if (!orderId) {
  location.href = "/dashboard.html";
}

/* ---------- Kembali ---------- */
el("backKeDaftar").onclick = (e) => {
  e.preventDefault();
  const ref = document.referrer;
  if (ref && ref.includes("selomuktiorder.vercel.app")) {
    location.href = ref;
  } else if (user && user.role === "produksi") {
    location.href = "/produksi.html";
  } else {
    location.href = "/dashboard.html";
  }
};

/* ---------- Load detail ---------- */
async function loadDetail() {
  try {
    const r = await api("/pesanan/" + orderId);
    renderDetail(r);
  } catch (e) {
    el("detailErr").textContent = "Gagal muat: " + e.message;
    el("detailErr").style.display = "block";
  }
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
  const btnEdit = el("btnEditPesanan");

  if (isProduksi) {
    // Produksi: sembunyikan Edit, tampilkan panel status
    if (editCard) editCard.style.display = "none";
    if (statusPanel) statusPanel.style.display = "";
    // Current status tag
    const currentTag = el("dCurrentStatusTag");
    const stepLabel = { "01": "belum diproses", "02": "sedang dikerjakan", "03": "telah selesai" };
    if (currentTag) {
      currentTag.textContent = stepLabel[r.status_alur] || r.status_alur;
      currentTag.className = "tag tag-current";
    }
    // Set selected radio
    const radios = document.querySelectorAll('input[name="status_alur"]');
    radios.forEach(rad => { rad.checked = (rad.value === (r.status_alur || "01")); });
    if (simpanBtn) {
      simpanBtn.style.display = "";
      simpanBtn.onclick = async () => {
        const checked = document.querySelector('input[name="status_alur"]:checked');
        const val = checked ? checked.value : "01";
        simpanBtn.disabled = true;
        try {
          await api("/pesanan/" + r.id, { method: "PATCH", body: JSON.stringify({ status_alur: val }) });
          await api("/produksi/" + r.id, { method: "PATCH", body: JSON.stringify({ current_step: val }) });
          loadDetail();
        } catch (e) { alert("Gagal simpan: " + e.message); }
        finally { simpanBtn.disabled = false; }
      };
    }
  } else {
    // Admin/Desainer: tampilkan Edit, sembunyikan panel status
    if (editCard) editCard.style.display = "";
    if (statusPanel) statusPanel.style.display = "none";
    if (btnEdit) {
      btnEdit.onclick = () => openEditModal(r);
    }
  }
}

/* ---------- Edit Modal (admin/desainer) ---------- */
async function openEditModal(r) {
  try {
    const data = await api("/pesanan/" + r.id);
    el("eId").value = data.id;
    el("eNomor").value = data.nomor_pesanan;
    el("eCust").value = data.nama_pelanggan;
    el("eLayanan").value = data.jenis_layanan || "";
    el("eUkuran").value = data.ukuran || "";
    el("eJumlah").value = data.jumlah || "";
    el("eHarga").value = data.harga_total || "";
    el("ePrioritas").value = data.prioritas || "normal";
    el("eStatus").value = data.status_alur || "01";
    el("eDeadline").value = data.deadline || "";
    if (user && user.role !== "produksi") el("eStatus").disabled = true;
    el("eCatatan").value = data.catatan || "";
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
    loadDetail();
  } catch (e) { alert("Gagal simpan: " + e.message); }
  finally { btn.disabled = false; }
};

/* ---------- Init ---------- */
loadDetail();
