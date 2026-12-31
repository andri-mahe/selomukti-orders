"""Selomukti Digital Printing — Sistem Informasi Pesanan & Produksi
Vercel Serverless Function (Python) + Supabase REST API (over HTTPS/IPv4).

Env wajib di Vercel (Settings > Environment Variables):
  SUPABASE_URL          https://<project>.supabase.co
  SUPABASE_SERVICE_ROLE_KEY  service_role key (RAHASIA, jangan commit)
"""

import hashlib
import hmac
import base64
import time
import json
import os
import re
import uuid
from datetime import date, datetime
from urllib.parse import parse_qs, urlencode, urlparse
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
SUPABASE_SERVICE_ROLE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
SUPABASE_ANON_KEY = os.environ.get("SUPABASE_ANON_KEY", "").strip()

REST = f"{SUPABASE_URL}/rest/v1" if SUPABASE_URL else ""

def _headers(prefer=None):
    key = SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY
    h = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if prefer:
        h["Prefer"] = prefer
    return h

def _sb_request(method, path, data=None, params=None, prefer=None):
    """Kirim request ke Supabase REST API. Returns list/dict or {'error':..., 'status':...}."""
    if not REST:
        return {"error": "SUPABASE_URL tidak dikonfigurasi", "status": 500}

    url = f"{REST}/{path.lstrip('/')}"
    if params:
        sep = "&" if "?" in url else "?"
        url += sep + urlencode(params)

    body = None
    if data is not None:
        body = json.dumps(data).encode("utf-8")

    req = Request(url, data=body, method=method, headers=_headers(prefer))
    try:
        with urlopen(req, timeout=30) as resp:
            txt = resp.read().decode("utf-8")
            if txt.strip():
                return json.loads(txt)
            return []
    except HTTPError as e:
        txt = e.read().decode("utf-8")
        try:
            err = json.loads(txt)
            err["status"] = e.code
            if "error" not in err:
                err["error"] = err.get("message") or err.get("code") or txt
            return err
        except Exception:
            return {"error": txt, "status": e.code}
    except URLError as e:
        return {"error": str(e), "status": 502}
    except Exception as e:
        return {"error": str(e), "status": 500}

def _now():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")

def _json(obj, status=200):
    body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    return status, "application/json; charset=utf-8", body



# ---------------- session token (HMAC-signed, pakai SUPABASE_SERVICE_ROLE_KEY sebagai secret) ----------------
def _secret():
    return (SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY or "").encode()

def _b64e(b): return base64.urlsafe_b64encode(b).decode().rstrip("=")
def _b64d(s):
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))

def make_token(user, ttl=8*3600):
    payload = {"u": user.get("id",""), "r": user.get("role",""), "exp": int(time.time()) + ttl}
    raw = json.dumps(payload, separators=(",",":")).encode()
    b64 = _b64e(raw)
    return b64 + "." + hmac.new(_secret(), b64.encode(), hashlib.sha256).hexdigest()

def verify_token(token):
    if not token or "." not in token:
        return None
    b, sig = token.split(".", 1)
    expect = hmac.new(_secret(), b.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expect):
        return None
    try:
        p = json.loads(_b64d(b))
    except Exception:
        return None
    if int(p.get("exp", 0)) < int(time.time()):
        return None
    return {"id": p.get("u",""), "role": p.get("r","")}

def _error(msg, status=400):
    return _json({"error": msg}, status)

def _body(qs, body):
    data = {}
    if body:
        try:
            data.update(json.loads(body))
        except Exception:
            pass
    for k, v in qs.items():
        if k not in data and v:
            data[k] = v[0]
    return data

# ---------------- auth ----------------

def auth_login(data):
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    if not username or not password:
        return _error("username dan kata sandi wajib diisi", 400)

    res = _sb_request("GET", "md_user", params={
        "select": "id,username,role,password_hash",
        "username": f"eq.{username}",
    })
    if isinstance(res, dict) and "error" in res:
        return _error("gagal memeriksa user", 500)
    if not res:
        return _error("username atau kata sandi salah", 401)

    row = res[0]
    stored_hash = row.get("password_hash", "")

    ok = False
    if stored_hash.startswith("$2") or stored_hash.startswith("$2a") or stored_hash.startswith("$2b"):
        try:
            import bcrypt
            ok = bcrypt.checkpw(password.encode("utf-8"), stored_hash.encode("utf-8"))
        except ImportError:
            ok = False
    else:
        # md5 or plain
        ok = (hashlib.md5(password.encode()).hexdigest() == stored_hash)

    if not ok:
        return _error("username atau kata sandi salah", 401)

    tok = make_token(row)
    return _json({
        "ok": True,
        "user": {"id": row["id"], "username": row["username"], "role": row["role"]},
        "token": tok,
    })

# ---------------- pelanggan ----------------

def list_pelanggan(qs):
    res = _sb_request("GET", "md_pelanggan", params={
        "select": "*",
        "order": "created_at.desc",
    })
    if isinstance(res, dict) and "error" in res:
        return _error(res["error"], res.get("status", 500))
    return _json(res)

def post_pelanggan(data):
    nama = (data.get("nama") or "").strip()
    if not nama:
        return _error("nama pelanggan wajib diisi", 400)
    res = _sb_request("POST", "md_pelanggan", data={
        "nama": nama,
        "alamat": data.get("alamat") or "",
        "no_telp": data.get("no_telp") or "",
    }, prefer="return=representation")
    if isinstance(res, dict) and "error" in res:
        return _error(res["error"], res.get("status", 500))
    row = res[0] if isinstance(res, list) and res else res
    return _json({"ok": True, "id": row.get("id"), "nama": row.get("nama"),
                  "alamat": row.get("alamat"), "no_telp": row.get("no_telp")}, 201)

# ---------------- pesanan ----------------

def _nomor_pesanan():
    return "ORD-" + date.today().strftime("%Y%m%d") + "-" + uuid.uuid4().hex[:4].upper()

def list_pesanan(qs):
    params = {"select": "*,md_produksi(current_step,catatan,updated_at)", "order": "created_at.desc"}
    status = qs.get("status_alur", [None])[0]
    prioritas = qs.get("prioritas", [None])[0]
    if status:
        params["status_alur"] = f"eq.{status}"
    if prioritas:
        params["prioritas"] = f"eq.{prioritas}"

    res = _sb_request("GET", "md_pesanan", params=params)
    if isinstance(res, dict) and "error" in res:
        return _error(res["error"], res.get("status", 500))
    return _json(res)

def post_pesanan(data):
    nama_pelanggan = (data.get("nama_pelanggan") or "").strip()
    if not nama_pelanggan:
        return _error("nama pelanggan wajib diisi", 400)

    status_alur = data.get("status_alur") or "01"
    nomor = _nomor_pesanan()

    res = _sb_request("POST", "md_pesanan", data={
        "nomor_pesanan": nomor,
        "nama_pelanggan": nama_pelanggan,
        "kontak": data.get("kontak") or None,
        "jenis_layanan": data.get("jenis_layanan") or "",
        "ukuran": data.get("ukuran") or "",
        "jumlah": int(data.get("jumlah") or 0),
        "harga_total": float(data.get("harga_total") or 0),
        "catatan": data.get("catatan") or None,
        "prioritas": data.get("prioritas") or "normal",
        "status_alur": status_alur,
        "deadline": data.get("deadline") or None,
        "jam_pengambilan": data.get("jam_pengambilan") or None,
    }, prefer="return=representation")

    if isinstance(res, dict) and "error" in res:
        return _error(res["error"], res.get("status", 500))

    row = res[0] if isinstance(res, list) and res else res
    pesanan_id = row.get("id")

    # Catatan produksi awal
    _sb_request("POST", "md_produksi", data={
        "pesanan_id": pesanan_id,
        "current_step": status_alur,
        "catatan": "Dibuat",
    })

    return _json({"ok": True, "id": pesanan_id, "nomor_pesanan": nomor,
                  "status_alur": status_alur}, 201)

def patch_pesanan(pesanan_id, data, user=None):
    if not user:
        return _error("login diperlukan", 401)
    sets = {}
    if "status_alur" in data and user.get("role") != "produksi":
        return _error("hanya produksi yang dapat mengubah status alur", 403)
    for field in ("jenis_layanan", "ukuran", "prioritas", "status_alur", "deadline"):
        if field in data:
            sets[field] = data[field]
    if "jumlah" in data:
        sets["jumlah"] = int(data["jumlah"] or 0)
    if "harga_total" in data:
        sets["harga_total"] = float(data["harga_total"] or 0)
    if not sets:
        return _error("tidak ada field yang diupdate", 400)

    res = _sb_request("PATCH", f"md_pesanan?id=eq.{pesanan_id}", data=sets, prefer="return=representation")
    if isinstance(res, dict) and "error" in res:
        return _error(res["error"], res.get("status", 500))

    if "status_alur" in sets:
        _sb_request("PATCH", f"md_produksi?pesanan_id=eq.{pesanan_id}", data={
            "current_step": sets["status_alur"],
        })

    return _json({"ok": True})

def get_pesanan(pesanan_id):
    res = _sb_request("GET", f"md_pesanan?id=eq.{pesanan_id}", params={
        "select": "*,md_produksi(current_step,catatan,updated_at)",
    })
    if isinstance(res, dict) and "error" in res:
        return _error(res["error"], res.get("status", 500))
    if not res:
        return _error("pesanan tidak ditemukan", 404)
    return _json(res[0])

# ---------------- produksi ----------------

def list_produksi(qs):
    params = {
        "select": "*,md_pesanan(nomor_pesanan,nama_pelanggan,jenis_layanan,ukuran,jumlah,harga_total,prioritas,status_alur,created_at,deadline)",
        "order": "updated_at.desc",
    }
    step = qs.get("current_step", [None])[0]
    if step:
        params["current_step"] = f"eq.{step}"

    res = _sb_request("GET", "md_produksi", params=params)
    if isinstance(res, dict) and "error" in res:
        return _error(res["error"], res.get("status", 500))
    return _json(res)

def patch_produksi(pesanan_id, data, user=None):
    if not user or user.get("role") != "produksi":
        return _error("hanya produksi yang dapat mengubah langkah produksi", 403)
    sets = {}
    if "current_step" in data:
        sets["current_step"] = data["current_step"]
    if "catatan" in data:
        sets["catatan"] = data["catatan"]
    if not sets:
        return _error("tidak ada field yang diupdate", 400)
    sets["updated_at"] = _now()

    res = _sb_request("PATCH", f"md_produksi?pesanan_id=eq.{pesanan_id}", data=sets)
    if isinstance(res, dict) and "error" in res:
        return _error(res["error"], res.get("status", 500))
    return _json({"ok": True})

def post_produksi_step(data):
    pesanan_id = data.get("pesanan_id")
    step = data.get("current_step", "01")
    catatan = data.get("catatan", "")
    if not pesanan_id:
        return _error("pesanan_id wajib diisi", 400)

    existing = _sb_request("GET", "md_produksi", params={
        "select": "id",
        "pesanan_id": f"eq.{pesanan_id}",
    })
    if isinstance(existing, dict) and "error" in existing:
        return _error(existing["error"], existing.get("status", 500))

    sets = {
        "current_step": step,
        "catatan": catatan,
        "updated_at": _now(),
    }

    if existing:
        res = _sb_request("PATCH", f"md_produksi?pesanan_id=eq.{pesanan_id}", data=sets)
    else:
        sets["pesanan_id"] = pesanan_id
        res = _sb_request("POST", "md_produksi", data=sets)

    if isinstance(res, dict) and "error" in res:
        return _error(res["error"], res.get("status", 500))

    _sb_request("PATCH", f"md_pesanan?id=eq.{pesanan_id}", data={"status_alur": step})

    return _json({"ok": True, "pesanan_id": pesanan_id, "current_step": step})

# ---------------- dashboard ----------------

def dashboard_stats():
    res_total = _sb_request("GET", "md_pesanan", params={"select": "id"})
    res_status = _sb_request("GET", "md_pesanan", params={"select": "status_alur"})
    res_prio = _sb_request("GET", "md_pesanan", params={"select": "prioritas"})
    res_pelanggan = _sb_request("GET", "md_pelanggan", params={"select": "id"})
    res_nilai = _sb_request("GET", "md_pesanan", params={"select": "harga_total"})

    if any(isinstance(r, dict) and "error" in r for r in [res_total, res_status, res_prio, res_pelanggan, res_nilai]):
        return _error("gagal mengambil statistik", 500)

    total = len(res_total) if isinstance(res_total, list) else 0
    by_status = {}
    for r in res_status:
        s = r.get("status_alur", "tidak diketahui")
        by_status[s] = by_status.get(s, 0) + 1
    by_prio = {}
    for r in res_prio:
        p = r.get("prioritas", "tidak diketahui")
        by_prio[p] = by_prio.get(p, 0) + 1
    total_pelanggan = len(res_pelanggan) if isinstance(res_pelanggan, list) else 0
    total_nilai = sum(float(r.get("harga_total") or 0) for r in res_nilai) if isinstance(res_nilai, list) else 0

    return _json({
        "total_pesanan": total,
        "total_pelanggan": total_pelanggan,
        "total_nilai": total_nilai,
        "by_status": [{"status_alur": k, "n": v} for k, v in by_status.items()],
        "by_prioritas": [{"prioritas": k, "n": v} for k, v in by_prio.items()],
    })

# ---------------- routing ----------------

def handle(method, path, query_string="", body=None, headers=None):
    """Wrapper aman: tangkap exception tak terduga -> JSON 500 (bukan FUNCTION_INVOCATION_FAILED)."""
    try:
        return _handle_impl(method, path, query_string, body, headers)
    except Exception as e:
        import traceback
        traceback.print_exc()
        return _error(f"{type(e).__name__}: {e}", 500)

def _current_user(headers):
    if not headers:
        return None
    auth = headers.get("Authorization") or headers.get("authorization") or ""
    if not auth.lower().startswith("bearer "):
        return None
    return verify_token(auth[7:])

def _handle_impl(method, path, query_string="", body=None, headers=None):
    qs = parse_qs(query_string or "")
    user = _current_user(headers)
    parsed_path = urlparse(path).path
    if len(parsed_path) > 1 and parsed_path.endswith("/"):
        parsed_path = parsed_path.rstrip("/")

    # health
    if parsed_path == "/api/health" and method == "GET":
        return _json({
            "ok": True, "app": "Selomukti Orders & Produksi",
            "db": "supabase-rest" if SUPABASE_URL else "offline",
        })

    # login
    if parsed_path == "/api/login" and method == "POST":
        return auth_login(_body(qs, body))

    # pelanggan
    if parsed_path == "/api/pelanggan" and method == "GET":
        return list_pelanggan(qs)
    if parsed_path == "/api/pelanggan" and method == "POST":
        return post_pelanggan(_body(qs, body))

    # pesanan
    if parsed_path == "/api/pesanan" and method == "GET":
        return list_pesanan(qs)
    if parsed_path == "/api/pesanan" and method == "POST":
        return post_pesanan(_body(qs, body))

    m = re.match(r"^/api/pesanan/([^/]+)$", parsed_path)
    if m:
        if method == "PATCH":
            return patch_pesanan(m.group(1), _body(qs, body), user)
        if method == "GET":
            return get_pesanan(m.group(1))

    # produksi
    if parsed_path == "/api/produksi" and method == "GET":
        return list_produksi(qs)
    m = re.match(r"^/api/produksi/([^/]+)$", parsed_path)
    if m and method == "PATCH":
        return patch_produksi(m.group(1), _body(qs, body), user)
    if parsed_path == "/api/produksi/step" and method == "POST":
        return post_produksi_step(_body(qs, body))

    # dashboard
    if parsed_path == "/api/dashboard/stats" and method == "GET":
        return dashboard_stats()

    return _error("endpoint tidak ditemukan", 404)

# ---------------- WSGI entry (Vercel) ----------------

def application(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET")
    path = environ.get("PATH_INFO", "/")
    query_string = environ.get("QUERY_STRING", "")
    try:
        length = int(environ.get("CONTENT_LENGTH", "0") or 0)
    except ValueError:
        length = 0
    body = environ["wsgi.input"].read(length) if length else None
    if body:
        body = body.decode("utf-8")

    auth = environ.get("HTTP_AUTHORIZATION", "")
    status, ct, data = handle(method, path, query_string, body, {"Authorization": auth} if auth else None)
    start_response(f"{status} OK", [
        ("Content-Type", ct),
        ("Content-Length", str(len(data))),
        ("Access-Control-Allow-Origin", "*"),
        ("Access-Control-Allow-Headers", "Content-Type"),
        ("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS"),
    ])
    return [data]

def handler(event, context):
    method = event.get("httpMethod", event.get("requestContext", {}).get("http", {}).get("method", "GET"))
    path = event.get("path", "/")
    query_string_params = event.get("queryStringParameters", {}) or {}
    qs = urlencode(query_string_params)
    body = event.get("body") or None
    headers = {}
    eh = event.get("headers") or {}
    auth = eh.get("Authorization") or eh.get("authorization")
    if auth:
        headers["Authorization"] = auth
    status, ct, data = handle(method, path, qs, body, headers)
    return {
        "statusCode": status,
        "headers": {"Content-Type": ct, "Access-Control-Allow-Origin": "*"},
        "body": data.decode("utf-8"),
    }

application = application
