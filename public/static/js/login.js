/* Login page logic */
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
    if (d.token) { user.token = d.token; localStorage.setItem("selomukti_token", d.token); }
    localStorage.setItem("selomukti_user", JSON.stringify(user));

    // Arahkan ke halaman sesuai role
    if (user.role === "produksi") {
      location.href = "/produksi.html";
    } else {
      location.href = "/dashboard.html";
    }
  } catch (e) {
    showErr("loginErr", e.message);
  } finally {
    btn.disabled = false;
  }
};
