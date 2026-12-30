"""Selomukti Digital Printing — Sistem Informasi Pesanan & Produksi
Vercel Serverless Function (Python) + Supabase Postgres.

Env wajib di Vercel (Settings > Environment Variables):
  DATABASE_URL   postgresql://... (Supabase pooler)
  SUPABASE_URL   https://<ref>.supabase.co
  SUPABASE_SERVICE_ROLE_KEY  service_role key (RAHASIA, jangan commit)

Fallback lokal: bila DATABASE_URL kosong, pakai SQLite di folder ini.
"""

import hashlib
import json
import os
import re
import sqlite3
from datetime import date, datetime
from urllib.parse import parse_qs, urlparse

BASE = os.path.dirname(os.path.abspath(__file__))
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
_USE_PG = bool(DATABASE_URL)

SCHEMA_SQLITE = """
CREATE TABLE IF NOT EXISTS md_user (
  id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL, role TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS md_pelanggan (
  id TEXT PRIMARY KEY, nama TEXT NOT NULL, alamat TEXT,
  no_telp TEXT, created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS md_pesanan (
  id TEXT PRIMARY KEY, nomor_pesanan TEXT UNIQUE NOT NULL,
  nama_pelanggan TEXT NOT NULL, jenis_layanan TEXT, ukuran TEXT,
  jumlah INTEGER DEFAULT 0, harga_total REAL DEFAULT 0,
  prioritas TEXT DEFAULT 'normal', status_alur TEXT DEFAULT '01',
  created_at TEXT DEFAULT (datetime('now')), deadline TEXT
);
CREATE TABLE IF NOT EXISTS md_produksi (
  id TEXT PRIMARY KEY, pesanan_id TEXT REFERENCES md_pesanan(id),
  current_step TEXT DEFAULT '01', catatan TEXT,
  updated_at TEXT DEFAULT (datetime('now'))
);
"""

class DB:
    def __init__(self):
        if _USE_PG:
            import psycopg2
            import psycopg2.extras
            self._pg = psycopg2
            self._extras = psycopg2.extras
            self.conn = None
        else:
            self.path = os.path.join(BASE, "selomukti_local.db")
            self.conn = sqlite3.connect(self.path)
            self.conn.row_factory = sqlite3.Row
            self.conn.execute("PRAGMA foreign_keys=ON")
            self.conn.executescript(SCHEMA_SQLITE)
            self.conn.commit()
            self._seed_sqlite()

    def _seed_sqlite(self):
        c = self.conn
        try:
            n = c.execute("SELECT COUNT(*) n FROM md_user").fetchone()[0]
        except Exception:
            n = 0
        if n == 0:
            import hashlib
            c.executemany(
                "INSERT OR IGNORE INTO md_user(id, username, password_hash, role, created_at) VALUES(?,?,?,?,?)",
                [
                    (_uuid(), "admin",     hashlib.md5("admin123".encode()).hexdigest(),     "admin", _now()),
                    (_uuid(), "desainer",  hashlib.md5("desainer123".encode()).hexdigest(),  "desainer", _now()),
                    (_uuid(), "produksi",  hashlib.md5("produksi123".encode()).hexdigest(),  "produksi", _now()),
                ],
            )
            c.commit()

    _pg_conn = None

    def _pgconnect(self):
        if self._pg_conn is None or getattr(self._pg_conn, "closed", 1):
            self._pg_conn = self._pg.connect(DATABASE_URL)
        return self._pg_conn

    def close(self):
        if _USE_PG and self._pg_conn is not None and not getattr(self._pg_conn, "closed", 1):
            try: self._pg_conn.close()
            except Exception: pass

    def execute(self, sql, args=()):
        if _USE_PG:
            sql_pg = sql.replace("?", "%s")
            conn = self._pgconnect()
            cur = conn.cursor(cursor_factory=self._extras.RealDictCursor)
            try:
                cur.execute(sql_pg, args)
                if cur.description:
                    return [dict(r) for r in cur.fetchall()]
                return []
            finally:
                cur.close()
        cur = self.conn.execute(sql, args)
        if cur.description:
            rows = [dict(r) for r in cur.fetchall()]
        else:
            rows = []
        self.conn.commit()
        return rows

    def commit(self):
        if _USE_PG and self._pg_conn is not None and not getattr(self._pg_conn, "closed", 1):
            self._pg_conn.commit()

    def fetchone(self, sql, args=()):
        rows = self.execute(sql, args)
        return rows[0] if rows else None

    def fetchall(self, sql, args=()):
        return self.execute(sql, args)


def get_db():
    return DB()


def _uuid():
    import uuid
    return str(uuid.uuid4())


def _now():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _json(obj, status=200):
    body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    return status, "application/json; charset=utf-8", body


def _error(msg, status=400):
    return _json({"error": msg}, status)


def _body(qs, body):
    """Ambil field dari JSON body atau query string."""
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

def auth_login(db, data):
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    if not username or not password:
        return _error("username dan password wajib diisi", 400)

    if _USE_PG:
        row = db.fetchone(
            "SELECT id, username, role, password_hash FROM md_user WHERE username=?",
            (username,))
    else:
        row = db.fetchone(
            "SELECT id, username, role, password_hash FROM md_user WHERE username=?",
            (username,))
    if not row:
        return _error("username atau kata sandi salah", 401)

    if _USE_PG:
        ok = db.execute(
            "SELECT password_hash = crypt(?, password_hash) AS ok FROM md_user WHERE id=?",
            (password, row["id"]))
        ok = ok[0]["ok"] if ok else False
    else:
        ok = (row["password_hash"] == hashlib.md5(password.encode()).hexdigest())

    if not ok:
        return _error("username atau kata sandi salah", 401)

    return _json({
        "ok": True,
        "user": {"id": row["id"], "username": row["username"], "role": row["role"]}
    })


# ---------------- pelanggan ----------------

def list_pelanggan(db, qs):
    rows = db.execute(
        "SELECT id, nama, alamat, no_telp, created_at FROM md_pelanggan "
        "ORDER BY created_at DESC")
    return _json(rows)


def post_pelanggan(db, data):
    nama = (data.get("nama") or "").strip()
    if not nama:
        return _error("nama pelanggan wajib diisi", 400)
    pid = _uuid()
    db.execute(
        "INSERT INTO md_pelanggan(id, nama, alamat, no_telp, created_at) "
        "VALUES(?,?,?,?,?)",
        (pid, nama, data.get("alamat") or "", data.get("no_telp") or "", _now()))
    db.commit()
    return _json({"ok": True, "id": pid, "nama": nama,
                  "alamat": data.get("alamat") or "",
                  "no_telp": data.get("no_telp") or ""}, 201)


# ---------------- pesanan ----------------

def _nomor_pesanan():
    return "ORD-" + date.today().strftime("%Y%m%d") + "-" + _uuid()[:4].upper()


def list_pesanan(db, qs):
    status = qs.get("status_alur", [None])[0]
    prioritas = qs.get("prioritas", [None])[0]
    sql = ("SELECT p.id, p.nomor_pesanan, p.nama_pelanggan, p.jenis_layanan, "
           "p.ukuran, p.jumlah, p.harga_total, p.prioritas, p.status_alur, "
           "p.created_at, p.deadline, pr.current_step "
           "FROM md_pesanan p LEFT JOIN md_produksi pr ON pr.pesanan_id = p.id "
           "WHERE 1=1")
    args = []
    if status:
        sql += " AND p.status_alur=?"
        args.append(status)
    if prioritas:
        sql += " AND p.prioritas=?"
        args.append(prioritas)
    sql += " ORDER BY p.created_at DESC"
    rows = db.execute(sql, tuple(args))
    return _json(rows)


def post_pesanan(db, data):
    nama_pelanggan = (data.get("nama_pelanggan") or "").strip()
    if not nama_pelanggan:
        return _error("nama pelanggan wajib diisi", 400)
    pid = _uuid()
    nomor = _nomor_pesanan()
    status_alur = data.get("status_alur") or "01"
    db.execute(
        "INSERT INTO md_pesanan(id, nomor_pesanan, nama_pelanggan, jenis_layanan, "
        "ukuran, jumlah, harga_total, prioritas, status_alur, created_at, deadline) "
        "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        (pid, nomor, nama_pelanggan, data.get("jenis_layanan") or "",
         data.get("ukuran") or "",
         int(data.get("jumlah") or 0),
         float(data.get("harga_total") or 0),
         data.get("prioritas") or "normal",
         status_alur, _now(), data.get("deadline") or None))
    # buat catatan produksi awal
    db.execute(
        "INSERT INTO md_produksi(id, pesanan_id, current_step, catatan, updated_at) "
        "VALUES(?,?,?,?,?)",
        (_uuid(), pid, status_alur, "Dibuat", _now()))
    db.commit()
    return _json({"ok": True, "id": pid, "nomor_pesanan": nomor,
                  "status_alur": status_alur}, 201)


def patch_pesanan(db, pesanan_id, data):
    sets, args = [], []
    for field in ("jenis_layanan", "ukuran", "prioritas", "status_alur", "deadline"):
        if field in data:
            sets.append(field + "=?")
            args.append(data[field])
    if "jumlah" in data:
        sets.append("jumlah=?"); args.append(int(data["jumlah"] or 0))
    if "harga_total" in data:
        sets.append("harga_total=?"); args.append(float(data["harga_total"] or 0))
    if not sets:
        return _error("tidak ada field yang diupdate", 400)
    args.append(pesanan_id)
    db.execute("UPDATE md_pesanan SET " + ", ".join(sets) + " WHERE id=?", tuple(args))
    # sinkronkan current_step ke md_produksi jika status_alur berubah
    if "status_alur" in data:
        db.execute(
            "UPDATE md_produksi SET current_step=?, updated_at=? WHERE pesanan_id=?",
            (data["status_alur"], _now(), pesanan_id))
    db.commit()
    return _json({"ok": True})


# ---------------- produksi ----------------

def list_produksi(db, qs):
    step = qs.get("current_step", [None])[0]
    sql = ("SELECT pr.id, pr.pesanan_id, pr.current_step, pr.catatan, pr.updated_at, "
           "p.nomor_pesanan, p.nama_pelanggan, p.jenis_layanan, p.ukuran, "
           "p.jumlah, p.harga_total, p.prioritas, p.status_alur, p.created_at, p.deadline "
           "FROM md_produksi pr JOIN md_pesanan p ON p.id = pr.pesanan_id WHERE 1=1")
    args = []
    if step:
        sql += " AND pr.current_step=?"
        args.append(step)
    sql += " ORDER BY pr.updated_at DESC"
    rows = db.execute(sql, tuple(args))
    return _json(rows)


def patch_produksi(db, pesanan_id, data):
    sets, args = [], []
    if "current_step" in data:
        sets.append("current_step=?"); args.append(data["current_step"])
    if "catatan" in data:
        sets.append("catatan=?"); args.append(data["catatan"])
    if not sets:
        return _error("tidak ada field yang diupdate", 400)
    sets.append("updated_at=?"); args.append(_now()); args.append(pesanan_id)
    # Upsert: cek dulu apakah row sudah ada
    existing = db.fetchone("SELECT id FROM md_produksi WHERE pesanan_id=?", (pesanan_id,))
    if existing:
        db.execute(
            "UPDATE md_produksi SET " + ", ".join(sets) + " WHERE pesanan_id=?",
            tuple(args))
    else:
        cols = ["id", "pesanan_id", "current_step", "catatan", "updated_at"]
        vals = [_uuid(), pesanan_id,
                data.get("current_step", "01"),
                data.get("catatan", ""),
                _now()]
        db.execute(
            "INSERT INTO md_produksi(" + ", ".join(cols) + ") VALUES(" +
            ", ".join(["?"] * len(cols)) + ")", tuple(vals))
    db.commit()
    return _json({"ok": True})


def post_produksi_step(db, data):
    """Upsert langkah produksi + sinkronkan status_alur pada md_pesanan."""
    pesanan_id = data.get("pesanan_id")
    step = data.get("current_step", "01")
    catatan = data.get("catatan", "")
    if not pesanan_id:
        return _error("pesanan_id wajib diisi", 400)
    # Upsert md_produksi: cek dulu apakah row sudah ada
    existing = db.fetchone("SELECT id FROM md_produksi WHERE pesanan_id=?", (pesanan_id,))
    if existing:
        db.execute(
            "UPDATE md_produksi SET current_step=?, catatan=?, updated_at=? WHERE pesanan_id=?",
            (step, catatan, _now(), pesanan_id))
    else:
        db.execute(
            "INSERT INTO md_produksi(id, pesanan_id, current_step, catatan, updated_at) "
            "VALUES(?,?,?,?,?)",
            (_uuid(), pesanan_id, step, catatan, _now()))
    # Sinkronkan status_alur pada md_pesanan
    db.execute("UPDATE md_pesanan SET status_alur=? WHERE id=?", (step, pesanan_id))
    db.commit()
    return _json({"ok": True, "pesanan_id": pesanan_id, "current_step": step})


# ---------------- dashboard ----------------

def dashboard_stats(db):
    total = db.execute("SELECT COUNT(*) n FROM md_pesanan")[0]["n"]
    by_status = db.execute(
        "SELECT status_alur, COUNT(*) n FROM md_pesanan GROUP BY status_alur")
    by_prio = db.execute(
        "SELECT prioritas, COUNT(*) n FROM md_pesanan GROUP BY prioritas")
    total_pelanggan = db.execute("SELECT COUNT(*) n FROM md_pelanggan")[0]["n"]
    total_nilai = db.execute("SELECT COALESCE(SUM(harga_total),0) total FROM md_pesanan")[0]["total"]
    return _json({
        "total_pesanan": total,
        "total_pelanggan": total_pelanggan,
        "total_nilai": float(total_nilai),
        "by_status": by_status,
        "by_prioritas": by_prio,
    })


# ---------------- routing ----------------

def handle(method, path, query_string="", body=None):
    """Return (status, content_type, bytes)."""
    qs = parse_qs(query_string or "")
    # Vercel rewrite /api/:path* -> /api/index.py?__path=:path*
    # Ambil path asli dari __path jika tersedia (production), else PATH_INFO (lokal)
    orig = qs.get("__path", [None])[0]
    if orig:
        parsed_path = "/api/" + orig
    else:
        parsed_path = urlparse(path).path
        # Vercel rewrite tanpa __path: PATH_INFO berakhir .py — strip sebelum routing
        if parsed_path.endswith(".py"):
            parsed_path = parsed_path[:-3] or "/"
    # normalisasi: hapus trailing slash kecuali root
    if len(parsed_path) > 1 and parsed_path.endswith("/"):
        parsed_path = parsed_path.rstrip("/")

    db = get_db()
    try:
        # health
        if parsed_path == "/api/health" and method == "GET":
            return _json({
                "ok": True, "app": "Selomukti Orders & Produksi",
                "db": "supabase-postgres" if _USE_PG else "sqlite-lokal",
            })

        # login
        if parsed_path == "/api/login" and method == "POST":
            return auth_login(db, _body(qs, body))

        # pelanggan
        if parsed_path == "/api/pelanggan" and method == "GET":
            return list_pelanggan(db, qs)
        if parsed_path == "/api/pelanggan" and method == "POST":
            return post_pelanggan(db, _body(qs, body))

        # pesanan
        if parsed_path == "/api/pesanan" and method == "GET":
            return list_pesanan(db, qs)
        if parsed_path == "/api/pesanan" and method == "POST":
            return post_pesanan(db, _body(qs, body))

        m = re.match(r"^/api/pesanan/([^/]+)$", parsed_path)
        if m:
            if method == "PATCH":
                return patch_pesanan(db, m.group(1), _body(qs, body))
            if method == "GET":
                row = db.fetchone(
                    "SELECT p.id, p.nomor_pesanan, p.nama_pelanggan, p.jenis_layanan, "
                    "p.ukuran, p.jumlah, p.harga_total, p.prioritas, p.status_alur, "
                    "p.created_at, p.deadline, pr.current_step, pr.catatan "
                    "FROM md_pesanan p LEFT JOIN md_produksi pr ON pr.pesanan_id=p.id "
                    "WHERE p.id=?", (m.group(1),))
                if not row:
                    return _error("pesanan tidak ditemukan", 404)
                return _json(row)

        # produksi
        if parsed_path == "/api/produksi" and method == "GET":
            return list_produksi(db, qs)
        m = re.match(r"^/api/produksi/([^/]+)$", parsed_path)
        if m and method == "PATCH":
            return patch_produksi(db, m.group(1), _body(qs, body))
        if parsed_path == "/api/produksi/step" and method == "POST":
            return post_produksi_step(db, _body(qs, body))

        # dashboard
        if parsed_path == "/api/dashboard/stats" and method == "GET":
            return dashboard_stats(db)

        return _error("endpoint tidak ditemukan", 404)
    finally:
        db.close()


# ---------------- WSGI entry (Vercel) ----------------

def application(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET")
    path = environ.get("PATH_INFO", "/")
    query_string = environ.get("QUERY_STRING", "")
    # Vercel sets x-vercel-original-url dengan path asli sebelum rewrite.
    # Gunakan untuk routing agar /api/health tetap terdeteksi meski
    # PATH_INFO menjadi /api/index.py setelah rewrite.
    orig_url = environ.get("HTTP_X_VERCEL_ORIGINAL_URL", "")
    if orig_url:
        from urllib.parse import urlparse
        path = urlparse(orig_url).path
    # baca body
    try:
        length = int(environ.get("CONTENT_LENGTH", "0") or 0)
    except ValueError:
        length = 0
    body = environ["wsgi.input"].read(length) if length else None
    if body:
        body = body.decode("utf-8")

    status, ct, data = handle(method, path, query_string, body)
    start_response(f"{status} OK", [
        ("Content-Type", ct),
        ("Content-Length", str(len(data))),
        ("Access-Control-Allow-Origin", "*"),
        ("Access-Control-Allow-Headers", "Content-Type"),
        ("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS"),
    ])
    return [data]


# Untuk environment yang mengharapkan handler(event, context)
def handler(event, context):
    method = event.get("httpMethod", event.get("requestContext", {}).get("http", {}).get("method", "GET"))
    path = event.get("path", "/")
    query_string = event.get("queryStringParameters", {}) or {}
    from urllib.parse import urlencode
    qs = urlencode(query_string)
    body = event.get("body") or None
    status, ct, data = handle(method, path, qs, body)
    return {
        "statusCode": status,
        "headers": {"Content-Type": ct, "Access-Control-Allow-Origin": "*"},
        "body": data.decode("utf-8"),
    }


application = application
