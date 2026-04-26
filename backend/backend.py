"""
TaskFlow Backend — FastAPI + SQLite + JWT Auth
"""

from fastapi import FastAPI, HTTPException, Depends, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, EmailStr
from typing import Optional
from jose import JWTError, jwt
import bcrypt # Replaced passlib with direct bcrypt
import sqlite3, json, datetime, secrets, os
from contextlib import contextmanager # Added for DB connection management

# ── Config ────────────────────────────────────────────────────────────────────

DB_PATH    = "taskflow.db"
JWT_SECRET = os.environ.get("JWT_SECRET", secrets.token_hex(32))
JWT_ALG    = "HS256"
JWT_EXPIRE_HOURS = 24

bearer   = HTTPBearer()

# ── Area helpers ──────────────────────────────────────────────────────────────

AREA_EXPAND = {
    "Dev":"Development","Design":"Design","Marketing":"Marketing/Content",
    "Leadership":"Leadership","Ops":"Operations","Strategy":"Strategy","Other":"Other"
}
AREA_SHRINK = {v:k for k,v in AREA_EXPAND.items()}

def norm_area(v): return AREA_EXPAND.get(v, v) if v else v
def shrink_area(v): return AREA_SHRINK.get(v, v) if v else v

def time_diff_mins(start: str, end: str) -> int:
    if not start or not end: return 0
    sh, sm = [int(x) for x in start.split(":")]
    eh, em = [int(x) for x in end.split(":")]
    diff = (eh*60+em) - (sh*60+sm)
    if diff < 0: diff += 1440
    return diff

# ── App ───────────────────────────────────────────────────────────────────────

app = FastAPI(title="TaskFlow API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], allow_methods=["*"], allow_headers=["*"], allow_credentials=True
)

# ── DB ────────────────────────────────────────────────────────────────────────

@contextmanager
def get_db():
    # check_same_thread=False is needed for FastAPI's async/sync worker threads
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
    finally:
        # Crucial: Close the connection to prevent memory/file descriptor leaks
        conn.close()

def init_db():
    with get_db() as conn:
        conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            name       TEXT    NOT NULL,
            email      TEXT    NOT NULL UNIQUE,
            password   TEXT    NOT NULL,
            role       TEXT    NOT NULL DEFAULT 'user',
            status     TEXT    NOT NULL DEFAULT 'pending',
            created_at TEXT    DEFAULT (datetime('now')),
            updated_at TEXT    DEFAULT (datetime('now'))
        )""")

        conn.execute("""
        CREATE TABLE IF NOT EXISTS tasks (
            id                 INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id            INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            title              TEXT NOT NULL,
            project            TEXT DEFAULT '',
            module             TEXT DEFAULT '',
            task_type          TEXT DEFAULT 'Feature',
            work_area          TEXT DEFAULT 'Development',
            priority           TEXT DEFAULT 'Medium',
            status             TEXT DEFAULT 'Todo',
            date               TEXT NOT NULL,
            planned_start      TEXT DEFAULT '',
            planned_end        TEXT DEFAULT '',
            actual_start       TEXT DEFAULT '',
            actual_end         TEXT DEFAULT '',
            time_block_success INTEGER DEFAULT NULL,
            effort             TEXT DEFAULT '',
            notes              TEXT DEFAULT '',
            tags               TEXT DEFAULT '',
            parent_id          INTEGER DEFAULT NULL,
            recurring          TEXT DEFAULT NULL,
            recurring_days     TEXT DEFAULT NULL,
            created_at         TEXT DEFAULT (datetime('now')),
            updated_at         TEXT DEFAULT (datetime('now'))
        )""")

        conn.execute("""
        CREATE TABLE IF NOT EXISTS weekly_reviews (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            week_start TEXT NOT NULL,
            wins       TEXT DEFAULT '',
            blockers   TEXT DEFAULT '',
            learnings  TEXT DEFAULT '',
            rating     INTEGER DEFAULT NULL,
            created_at TEXT DEFAULT (datetime('now')),
            UNIQUE(user_id, week_start)
        )""")
        conn.commit()

init_db()

# ── Auth helpers ──────────────────────────────────────────────────────────────

def hash_password(plain: str) -> str:
    # Direct bcrypt implementation, avoiding passlib crashes
    salt = bcrypt.gensalt()
    hashed_bytes = bcrypt.hashpw(plain.encode('utf-8'), salt)
    return hashed_bytes.decode('utf-8')

def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode('utf-8'), hashed.encode('utf-8'))
    except ValueError:
        return False

def create_token(user_id: int, email: str, role: str) -> str:
    # Replaced deprecated utcnow() with timezone-aware datetime
    exp = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=JWT_EXPIRE_HOURS)
    return jwt.encode({"sub": str(user_id), "email": email, "role": role, "exp": exp}, JWT_SECRET, algorithm=JWT_ALG)

def decode_token(token: str) -> dict:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")

def get_current_user(creds: HTTPAuthorizationCredentials = Depends(bearer)):
    payload = decode_token(creds.credentials)
    with get_db() as conn:
        row = conn.execute("SELECT * FROM users WHERE id=?", (int(payload["sub"]),)).fetchone()
    if not row:
        raise HTTPException(401, "User not found")
    user = dict(row)
    if user["status"] == "pending":
        raise HTTPException(403, "Account pending admin approval")
    if user["status"] == "disabled":
        raise HTTPException(403, "Account has been disabled")
    return user

def require_admin(user=Depends(get_current_user)):
    if user["role"] != "admin":
        raise HTTPException(403, "Admin access required")
    return user

# ── Pydantic models ───────────────────────────────────────────────────────────

class SignupIn(BaseModel):
    name: str
    email: EmailStr # Added proper email validation
    password: str

class LoginIn(BaseModel):
    email: EmailStr
    password: str

class TaskIn(BaseModel):
    title: str
    project: Optional[str] = ""
    module: Optional[str] = ""
    task_type: Optional[str] = "Feature"
    work_area: Optional[str] = "Development"
    priority: Optional[str] = "Medium"
    status: Optional[str] = "Todo"
    date: str
    planned_start: Optional[str] = ""
    planned_end: Optional[str] = ""
    actual_start: Optional[str] = ""
    actual_end: Optional[str] = ""
    time_block_success: Optional[bool] = None
    effort: Optional[str] = ""
    notes: Optional[str] = ""
    tags: Optional[str] = ""
    parent_id: Optional[int] = None
    recurring: Optional[str] = None
    recurring_days: Optional[str] = None

class TaskPatch(BaseModel):
    title: Optional[str] = None
    project: Optional[str] = None
    module: Optional[str] = None
    task_type: Optional[str] = None
    work_area: Optional[str] = None
    priority: Optional[str] = None
    status: Optional[str] = None
    date: Optional[str] = None
    planned_start: Optional[str] = None
    planned_end: Optional[str] = None
    actual_start: Optional[str] = None
    actual_end: Optional[str] = None
    time_block_success: Optional[bool] = None
    effort: Optional[str] = None
    notes: Optional[str] = None
    tags: Optional[str] = None
    parent_id: Optional[int] = None
    recurring: Optional[str] = None
    recurring_days: Optional[str] = None

class WeeklyReviewIn(BaseModel):
    week_start: str
    wins: Optional[str] = ""
    blockers: Optional[str] = ""
    learnings: Optional[str] = ""
    rating: Optional[int] = None

class UserStatusPatch(BaseModel):
    status: str

class UserRolePatch(BaseModel):
    role: str

# ── Row helpers ───────────────────────────────────────────────────────────────

def row_to_dict(row):
    d = dict(row)
    tbs = d.get("time_block_success")
    d["time_block_success"] = None if tbs is None else bool(tbs)
    return d

def safe_user(row) -> dict:
    d = dict(row)
    d.pop("password", None)
    return d

# ── Recurring helper (now user-scoped) ────────────────────────────────────────

def ensure_recurring_for_date(date_str: str, user_id: int):
    with get_db() as conn:
        date = datetime.date.fromisoformat(date_str)
        templates = conn.execute(
            "SELECT * FROM tasks WHERE user_id=? AND recurring IS NOT NULL AND recurring != 'instance' AND parent_id IS NULL",
            (user_id,)
        ).fetchall()
        for tmpl in templates:
            t = dict(tmpl)
            should_create = False
            if t["recurring"] == "daily":
                should_create = True
            elif t["recurring"] == "weekly":
                days = json.loads(t["recurring_days"] or "[]")
                should_create = date.weekday() in days
            elif t["recurring"] == "monthly":
                orig = datetime.date.fromisoformat(t["date"])
                should_create = (date.day == orig.day)

            if should_create:
                exists = conn.execute(
                    "SELECT id FROM tasks WHERE user_id=? AND title=? AND date=? AND parent_id=?",
                    (user_id, t["title"], date_str, t["id"])
                ).fetchone()
                if not exists:
                    conn.execute("""
                        INSERT INTO tasks
                          (user_id,title,project,module,task_type,work_area,priority,status,
                           date,planned_start,planned_end,effort,notes,tags,parent_id,recurring)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                    """, (
                        user_id, t["title"], t["project"], t["module"],
                        t["task_type"], t["work_area"], t["priority"], "Todo", date_str,
                        t["planned_start"], t["planned_end"],
                        t["effort"], t["notes"], t["tags"], t["id"], "instance"
                    ))
        conn.commit()

# ═══════════════════════════════════════════════════════════════════════════════
# AUTH ROUTES
# ═══════════════════════════════════════════════════════════════════════════════

@app.post("/auth/signup", status_code=201)
def signup(body: SignupIn):
    if len(body.password) < 6:
        raise HTTPException(400, "Password must be at least 6 characters")
    with get_db() as conn:
        existing = conn.execute("SELECT id FROM users WHERE email=?", (body.email.lower(),)).fetchone()
        if existing:
            raise HTTPException(409, "Email already registered")

        count = conn.execute("SELECT COUNT(*) as n FROM users").fetchone()["n"]
        role   = "admin" if count == 0 else "user"
        status = "active" if count == 0 else "pending"

        cur = conn.execute(
            "INSERT INTO users (name,email,password,role,status) VALUES (?,?,?,?,?)",
            (body.name.strip(), body.email.lower(), hash_password(body.password), role, status)
        )
        conn.commit()
        row = conn.execute("SELECT * FROM users WHERE id=?", (cur.lastrowid,)).fetchone()
        user = safe_user(row)

    token = create_token(user["id"], user["email"], user["role"])
    return {"access_token": token, "token_type": "bearer", "user": user}

@app.post("/auth/login")
def login(body: LoginIn):
    with get_db() as conn:
        row = conn.execute("SELECT * FROM users WHERE email=?", (body.email.lower(),)).fetchone()
    if not row:
        raise HTTPException(401, "Invalid email or password")
    
    user = dict(row)
    if not verify_password(body.password, user["password"]):
        raise HTTPException(401, "Invalid email or password")

    if user["status"] == "pending":
        raise HTTPException(403, "Your account is pending admin approval")
    if user["status"] == "disabled":
        raise HTTPException(403, "Your account has been disabled")

    safe = safe_user(row)
    token = create_token(safe["id"], safe["email"], safe["role"])
    return {"access_token": token, "token_type": "bearer", "user": safe}

@app.get("/auth/me")
def me(user=Depends(get_current_user)):
    return safe_user_from_id(user["id"])

def safe_user_from_id(uid: int) -> dict:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
        return safe_user(row)

# ═══════════════════════════════════════════════════════════════════════════════
# ADMIN ROUTES
# ═══════════════════════════════════════════════════════════════════════════════

@app.get("/admin/users")
def list_users(admin=Depends(require_admin)):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id,name,email,role,status,created_at FROM users ORDER BY created_at DESC"
        ).fetchall()
        result = []
        for r in rows:
            u = dict(r)
            cnt = conn.execute("SELECT COUNT(*) as n FROM tasks WHERE user_id=?", (u["id"],)).fetchone()["n"]
            u["task_count"] = cnt
            result.append(u)
        return result

@app.patch("/admin/users/{user_id}/status")
def set_user_status(user_id: int, body: UserStatusPatch, admin=Depends(require_admin)):
    if body.status not in ("active", "disabled", "pending"):
        raise HTTPException(400, "status must be active | disabled | pending")
    if user_id == admin["id"] and body.status == "disabled":
        raise HTTPException(400, "You cannot disable your own account")
    with get_db() as conn:
        row = conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        if not row: raise HTTPException(404, "User not found")
        conn.execute(
            "UPDATE users SET status=?, updated_at=datetime('now') WHERE id=?",
            (body.status, user_id)
        )
        conn.commit()
        return safe_user(conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone())

@app.patch("/admin/users/{user_id}/role")
def set_user_role(user_id: int, body: UserRolePatch, admin=Depends(require_admin)):
    if body.role not in ("admin", "user"):
        raise HTTPException(400, "role must be admin | user")
    if user_id == admin["id"] and body.role == "user":
        raise HTTPException(400, "You cannot remove your own admin role")
    with get_db() as conn:
        row = conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        if not row: raise HTTPException(404, "User not found")
        conn.execute(
            "UPDATE users SET role=?, updated_at=datetime('now') WHERE id=?",
            (body.role, user_id)
        )
        conn.commit()
        return safe_user(conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone())

@app.delete("/admin/users/{user_id}")
def delete_user(user_id: int, admin=Depends(require_admin)):
    if user_id == admin["id"]:
        raise HTTPException(400, "You cannot delete your own account")
    with get_db() as conn:
        conn.execute("DELETE FROM users WHERE id=?", (user_id,)) 
        conn.commit()
    return {"deleted": user_id}

@app.get("/admin/stats")
def admin_stats(admin=Depends(require_admin)):
    with get_db() as conn:
        total_users   = conn.execute("SELECT COUNT(*) as n FROM users").fetchone()["n"]
        pending_users = conn.execute("SELECT COUNT(*) as n FROM users WHERE status='pending'").fetchone()["n"]
        active_users  = conn.execute("SELECT COUNT(*) as n FROM users WHERE status='active'").fetchone()["n"]
        total_tasks   = conn.execute("SELECT COUNT(*) as n FROM tasks").fetchone()["n"]
        return {
            "total_users": total_users,
            "pending_users": pending_users,
            "active_users": active_users,
            "total_tasks": total_tasks,
        }

# ═══════════════════════════════════════════════════════════════════════════════
# TASK ROUTES (user-scoped)
# ═══════════════════════════════════════════════════════════════════════════════

@app.get("/tasks")
def get_tasks(date: Optional[str]=None, project: Optional[str]=None,
              status: Optional[str]=None, search: Optional[str]=None,
              user=Depends(get_current_user)):
    uid = user["id"]
    if date: ensure_recurring_for_date(date, uid)
    with get_db() as conn:
        q = "SELECT * FROM tasks WHERE user_id=?"
        params = [uid]
        if date:    q += " AND date=?";    params.append(date)
        if project: q += " AND project=?"; params.append(project)
        if status:  q += " AND status=?";  params.append(status)
        if search:
            q += " AND (title LIKE ? OR project LIKE ? OR notes LIKE ?)"
            params += [f"%{search}%", f"%{search}%", f"%{search}%"]
        q += " ORDER BY date DESC, planned_start ASC, id DESC"
        return [row_to_dict(r) for r in conn.execute(q, params).fetchall()]

@app.get("/tasks/{task_id}")
def get_task(task_id: int, user=Depends(get_current_user)):
    with get_db() as conn:
        row = conn.execute("SELECT * FROM tasks WHERE id=? AND user_id=?", (task_id, user["id"])).fetchone()
        if not row: raise HTTPException(404, "Task not found")
        return row_to_dict(row)

@app.post("/tasks", status_code=201)
def create_task(task: TaskIn, user=Depends(get_current_user)):
    uid = user["id"]
    tbs = None if task.time_block_success is None else int(task.time_block_success)
    with get_db() as conn:
        cur = conn.execute("""
            INSERT INTO tasks
              (user_id,title,project,module,task_type,work_area,priority,status,date,
               planned_start,planned_end,actual_start,actual_end,time_block_success,
               effort,notes,tags,parent_id,recurring,recurring_days)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        """, (
            uid, task.title, task.project or "", task.module or "",
            task.task_type, norm_area(task.work_area), task.priority, task.status, task.date,
            task.planned_start or "", task.planned_end or "",
            task.actual_start or "", task.actual_end or "", tbs,
            task.effort or "", task.notes or "", task.tags or "",
            task.parent_id, task.recurring, task.recurring_days
        ))
        conn.commit()
        return row_to_dict(conn.execute("SELECT * FROM tasks WHERE id=?", (cur.lastrowid,)).fetchone())

@app.patch("/tasks/{task_id}")
def update_task(task_id: int, patch: TaskPatch, user=Depends(get_current_user)):
    with get_db() as conn:
        existing = conn.execute("SELECT * FROM tasks WHERE id=? AND user_id=?", (task_id, user["id"])).fetchone()
        if not existing: raise HTTPException(404, "Task not found")
        
        # Updated to Pydantic V2 syntax
        data = patch.model_dump(exclude_unset=True)
        if not data: return row_to_dict(existing)
        
        updates = {}
        for k,v in data.items():
            if k == "time_block_success": updates[k] = None if v is None else int(v)
            elif k == "work_area":        updates[k] = norm_area(v) if v else v
            else:                         updates[k] = v
        updates["updated_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
        
        set_clause = ", ".join(f"{k}=?" for k in updates)
        conn.execute(f"UPDATE tasks SET {set_clause} WHERE id=? AND user_id=?",
                     [*updates.values(), task_id, user["id"]])
        conn.commit()
        return row_to_dict(conn.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone())

@app.delete("/tasks/{task_id}")
def delete_task(task_id: int, user=Depends(get_current_user)):
    with get_db() as conn:
        conn.execute("DELETE FROM tasks WHERE (id=? OR parent_id=?) AND user_id=?",
                     (task_id, task_id, user["id"]))
        conn.commit()
    return {"deleted": task_id}

# ═══════════════════════════════════════════════════════════════════════════════
# ANALYTICS (user-scoped)
# ═══════════════════════════════════════════════════════════════════════════════

@app.get("/analytics/week")
def week_analytics(start: str, user=Depends(get_current_user)):
    try: start_date = datetime.date.fromisoformat(start)
    except ValueError: raise HTTPException(400, "Invalid date")
    uid = user["id"]
    result = []
    with get_db() as conn:
        for i in range(7):
            d = (start_date + datetime.timedelta(days=i)).isoformat()
            rows  = conn.execute("SELECT * FROM tasks WHERE user_id=? AND date=?", (uid, d)).fetchall()
            tasks = [dict(r) for r in rows]
            done    = sum(1 for t in tasks if t["status"]=="Done")
            total   = len(tasks)
            blocked = sum(1 for t in tasks if t["status"]=="Blocked")
            planned_mins = sum(time_diff_mins(t["planned_start"], t["planned_end"]) for t in tasks)
            actual_mins  = sum(time_diff_mins(t["actual_start"],  t["actual_end"])  for t in tasks)
            tb_planned = sum(1 for t in tasks if t["planned_start"])
            tb_success = sum(1 for t in tasks if t["time_block_success"]==1)
            by_type, by_area = {}, {}
            for t in tasks:
                tt = t["task_type"] or "Other"
                by_type[tt] = by_type.get(tt,0)+1
                wa = shrink_area(t["work_area"] or "Other")
                by_area[wa] = by_area.get(wa,0)+1
            result.append({"date":d,"done":done,"total":total,"blocked":blocked,
                "planned_mins":planned_mins,"actual_mins":actual_mins,
                "tb_planned":tb_planned,"tb_success":tb_success,
                "by_type":by_type,"by_area":by_area})
    return result

@app.get("/analytics/projects")
def project_analytics(user=Depends(get_current_user)):
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM tasks WHERE user_id=?", (user["id"],)).fetchall()
        projects: dict = {}
        for r in rows:
            t = dict(r)
            p = (t["project"] or "").strip() or "—"
            if p not in projects:
                projects[p] = {"total":0,"done":0,"blocked":0,"in_progress":0}
            projects[p]["total"] += 1
            if t["status"]=="Done":        projects[p]["done"] += 1
            if t["status"]=="Blocked":     projects[p]["blocked"] += 1
            if t["status"]=="In Progress": projects[p]["in_progress"] += 1
        return projects

# ═══════════════════════════════════════════════════════════════════════════════
# WEEKLY REVIEWS (user-scoped)
# ═══════════════════════════════════════════════════════════════════════════════

@app.get("/reviews/{week_start}")
def get_review(week_start: str, user=Depends(get_current_user)):
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM weekly_reviews WHERE user_id=? AND week_start=?",
            (user["id"], week_start)
        ).fetchone()
        return dict(row) if row else {}

@app.put("/reviews/{week_start}")
def upsert_review(week_start: str, review: WeeklyReviewIn, user=Depends(get_current_user)):
    uid = user["id"]
    with get_db() as conn:
        conn.execute("""
            INSERT INTO weekly_reviews (user_id, week_start, wins, blockers, learnings, rating)
            VALUES (?,?,?,?,?,?)
            ON CONFLICT(user_id, week_start) DO UPDATE SET
                wins=excluded.wins, blockers=excluded.blockers,
                learnings=excluded.learnings, rating=excluded.rating
        """, (uid, week_start, review.wins, review.blockers, review.learnings, review.rating))
        conn.commit()
        return dict(conn.execute(
            "SELECT * FROM weekly_reviews WHERE user_id=? AND week_start=?", (uid, week_start)
        ).fetchone())

# ═══════════════════════════════════════════════════════════════════════════════
# META
# ═══════════════════════════════════════════════════════════════════════════════

@app.get("/projects")
def get_projects(user=Depends(get_current_user)):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT DISTINCT project FROM tasks WHERE user_id=? AND project!='' ORDER BY project",
            (user["id"],)
        ).fetchall()
        return [r["project"] for r in rows]

@app.get("/health")
def health():
    return {"status": "ok", "db": DB_PATH}

# ── Run ───────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    print("\n  TaskFlow API  →  http://localhost:8000")
    print("  Swagger docs  →  http://localhost:8000/docs")
    print(f"  JWT secret    →  {'(from env)' if 'JWT_SECRET' in os.environ else '(generated — set JWT_SECRET env var for persistence)'}\n")
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=False)