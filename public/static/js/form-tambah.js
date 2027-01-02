/* Form Tambah Pesanan page */
requireAuth();
renderShell();

el("navKeluar").onclick = logout;

/* ---------- Nav ---------- */
$$(".nav-item[data-sec]").forEach(n => {
  n.onclick = () => {
    const sec = n.dataset.sec;
    if (sec === "secAkun") location.href = "/dashboard.html#akun";
    else if (sec === "secPrioritas") location.href = "/dashboard.html#prioritas";
    else location.href = "/dashboard.html";
  };
});

/* ---------- Kembali ---------- */
el("btnKembaliForm").onclick = () => { location.href = "/dashboard.html"; };

/* ---------- Form ---------- */
function genNomor() {
  const d = new Date().toISOString().slice(0,10).replace(/-/g,"");
  return "ORM-" + d + "-" + Math.random().toString(36).slice(2,6).toUpperCase();
}

el("formPesanan").reset();
el("pNomor").value = genNomor();
el("pJumlah").value = 1;
el("pStatus").value = "01";
showErr("pesananErr", "");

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
    location.href = "/dashboard.html";
  } catch (e) {
    showErr("pesananErr", e.message);
  } finally {
    btn.disabled = false;
  }
};
