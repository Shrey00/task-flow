"""
TaskFlow Backend — FastAPI + SQLite
Run:
    pip install fastapi uvicorn
    python backend.py
API available at http://localhost:8000
"""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List
import sqlite3, json, datetime, os

DB_PATH = "taskflow.db"
WORK_AREA_MAP = {
    "Dev":"Development","Design":"Design","Marketing":"Marketing/Content",
    "Leadership":"Leadership","Ops":"Operations","Strategy":"Strategy","Other":"Other"
}
def norm_area(v): return WORK_AREA_MAP.get(v,v) if v else v

app = FastAPI(title="TaskFlow API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─────────────────────────────────────────
# DB SETUP
# ─────────────────────────────────────────

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    with get_db() as conn:
        conn.execute("""
        CREATE TABLE IF NOT EXISTS tasks (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            title       TEXT NOT NULL,
            project     TEXT DEFAULT '',
            module      TEXT DEFAULT '',
            task_type   TEXT DEFAULT 'Feature',
            work_area   TEXT DEFAULT 'Development',
            priority    TEXT DEFAULT 'Medium',
            status      TEXT DEFAULT 'Todo',
            date        TEXT NOT NULL,
            planned_start TEXT DEFAULT '',
            planned_end   TEXT DEFAULT '',
            actual_start  TEXT DEFAULT '',
            actual_end    TEXT DEFAULT '',
            time_block_success INTEGER DEFAULT NULL,
            effort      TEXT DEFAULT '',
            notes       TEXT DEFAULT '',
            tags        TEXT DEFAULT '',
            parent_id   INTEGER DEFAULT NULL,
            recurring   TEXT DEFAULT NULL,
            recurring_days TEXT DEFAULT NULL,
            created_at  TEXT DEFAULT (datetime('now')),
            updated_at  TEXT DEFAULT (datetime('now'))
        )
        """)
        conn.execute("""
        CREATE TABLE IF NOT EXISTS weekly_reviews (
            id        INTEGER PRIMARY KEY AUTOINCREMENT,
            week_start TEXT UNIQUE NOT NULL,
            wins      TEXT DEFAULT '',
            blockers  TEXT DEFAULT '',
            learnings TEXT DEFAULT '',
            rating    INTEGER DEFAULT NULL,
            created_at TEXT DEFAULT (datetime('now'))
        )
        """)
        conn.commit()

init_db()

# ─────────────────────────────────────────
# MODELS
# ─────────────────────────────────────────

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
    recurring: Optional[str] = None        # "daily" | "weekly" | "monthly" | None
    recurring_days: Optional[str] = None   # JSON list of weekday ints for weekly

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

# ─────────────────────────────────────────
# HELPERS
# ─────────────────────────────────────────

def row_to_dict(row):
    d = dict(row)
    if d.get("time_block_success") is not None:
        d["time_block_success"] = bool(d["time_block_success"])
    return d

def ensure_recurring_for_date(date_str: str):
    """Auto-generate recurring task instances for a given date if they don't exist."""
    with get_db() as conn:
        date = datetime.date.fromisoformat(date_str)
        templates = conn.execute(
            "SELECT * FROM tasks WHERE recurring IS NOT NULL AND parent_id IS NULL"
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
                    "SELECT id FROM tasks WHERE title=? AND date=? AND parent_id=?",
                    (t["title"], date_str, t["id"])
                ).fetchone()
                if not exists:
                    conn.execute("""
                        INSERT INTO tasks (title,project,module,task_type,work_area,priority,status,
                            date,planned_start,planned_end,effort,notes,tags,parent_id,recurring)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                    """, (t["title"], t["project"], t["module"], t["task_type"], t["work_area"],
                          t["priority"], "Todo", date_str, t["planned_start"], t["planned_end"],
                          t["effort"], t["notes"], t["tags"], t["id"], "instance"))
        conn.commit()

# ─────────────────────────────────────────
# TASK ROUTES
# ─────────────────────────────────────────

@app.get("/tasks")
def get_tasks(date: Optional[str] = None, project: Optional[str] = None,
              status: Optional[str] = None, search: Optional[str] = None):
    if date:
        ensure_recurring_for_date(date)
    with get_db() as conn:
        q = "SELECT * FROM tasks WHERE 1=1"
        params = []
        if date:
            q += " AND date=?"
            params.append(date)
        if project:
            q += " AND project=?"
            params.append(project)
        if status:
            q += " AND status=?"
            params.append(status)
        if search:
            q += " AND (title LIKE ? OR project LIKE ? OR notes LIKE ?)"
            params += [f"%{search}%", f"%{search}%", f"%{search}%"]
        q += " ORDER BY date DESC, planned_start ASC, id DESC"
        rows = conn.execute(q, params).fetchall()
        return [row_to_dict(r) for r in rows]

@app.get("/tasks/{task_id}")
def get_task(task_id: int):
    with get_db() as conn:
        row = conn.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Task not found")
        return row_to_dict(row)

@app.post("/tasks", status_code=201)
def create_task(task: TaskIn):
    with get_db() as conn:
        cur = conn.execute("""
            INSERT INTO tasks (title,project,module,task_type,work_area,priority,status,date,
                planned_start,planned_end,actual_start,actual_end,time_block_success,
                effort,notes,tags,parent_id,recurring,recurring_days)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        """, (task.title, task.project, task.module, task.task_type, norm_area(task.work_area),
              task.priority, task.status, task.date, task.planned_start, task.planned_end,
              task.actual_start, task.actual_end,
              None if task.time_block_success is None else int(task.time_block_success),
              task.effort, task.notes, task.tags, task.parent_id,
              task.recurring, task.recurring_days))
        conn.commit()
        row = conn.execute("SELECT * FROM tasks WHERE id=?", (cur.lastrowid,)).fetchone()
        return row_to_dict(row)

@app.patch("/tasks/{task_id}")
def update_task(task_id: int, patch: TaskPatch):
    with get_db() as conn:
        existing = conn.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
        if not existing:
            raise HTTPException(404, "Task not found")
        updates = {k: v for k, v in patch.dict().items() if v is not None}
        if "time_block_success" in patch.dict() and patch.time_block_success is not None:
            updates["time_block_success"] = int(patch.time_block_success)
        if "work_area" in updates: updates["work_area"] = norm_area(updates["work_area"])
        updates["updated_at"] = datetime.datetime.now().isoformat()
        if not updates:
            return row_to_dict(existing)
        set_clause = ", ".join(f"{k}=?" for k in updates)
        conn.execute(f"UPDATE tasks SET {set_clause} WHERE id=?",
                     [*updates.values(), task_id])
        conn.commit()
        row = conn.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
        return row_to_dict(row)

@app.delete("/tasks/{task_id}")
def delete_task(task_id: int):
    with get_db() as conn:
        conn.execute("DELETE FROM tasks WHERE id=? OR parent_id=?", (task_id, task_id))
        conn.commit()
        return {"deleted": task_id}

# ─────────────────────────────────────────
# ANALYTICS ROUTES
# ─────────────────────────────────────────

@app.get("/analytics/week")
def week_analytics(start: str):
    """start = YYYY-MM-DD (Monday). Returns 7 days of stats."""
    start_date = datetime.date.fromisoformat(start)
    result = []
    with get_db() as conn:
        for i in range(7):
            d = (start_date + datetime.timedelta(days=i)).isoformat()
            rows = conn.execute("SELECT * FROM tasks WHERE date=?", (d,)).fetchall()
            tasks = [dict(r) for r in rows]
            done = sum(1 for t in tasks if t["status"] == "Done")
            total = len(tasks)
            blocked = sum(1 for t in tasks if t["status"] == "Blocked")

            # effort minutes: parse "2h", "30m", "1.5h"
            planned_mins, actual_mins = 0, 0
            for t in tasks:
                if t["planned_start"] and t["planned_end"]:
                    ps = [int(x) for x in t["planned_start"].split(":")]
                    pe = [int(x) for x in t["planned_end"].split(":")]
                    planned_mins += (pe[0]*60+pe[1]) - (ps[0]*60+ps[1])
                if t["actual_start"] and t["actual_end"]:
                    as_ = [int(x) for x in t["actual_start"].split(":")]
                    ae  = [int(x) for x in t["actual_end"].split(":")]
                    actual_mins += (ae[0]*60+ae[1]) - (as_[0]*60+as_[1])

            tb_planned = sum(1 for t in tasks if t["planned_start"])
            tb_success = sum(1 for t in tasks if t["time_block_success"] == 1)

            by_type = {}
            by_area = {}
            for t in tasks:
                by_type[t["task_type"]] = by_type.get(t["task_type"], 0) + 1
                by_area[t["work_area"]] = by_area.get(t["work_area"], 0) + 1

            result.append({
                "date": d, "done": done, "total": total, "blocked": blocked,
                "planned_mins": planned_mins, "actual_mins": actual_mins,
                "tb_planned": tb_planned, "tb_success": tb_success,
                "by_type": by_type, "by_area": by_area
            })
    return result

@app.get("/analytics/projects")
def project_analytics():
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM tasks").fetchall()
        tasks = [dict(r) for r in rows]
        projects = {}
        for t in tasks:
            p = t["project"] or "—"
            if p not in projects:
                projects[p] = {"total": 0, "done": 0, "blocked": 0, "in_progress": 0}
            projects[p]["total"] += 1
            if t["status"] == "Done": projects[p]["done"] += 1
            if t["status"] == "Blocked": projects[p]["blocked"] += 1
            if t["status"] == "In Progress": projects[p]["in_progress"] += 1
        return projects

# ─────────────────────────────────────────
# WEEKLY REVIEW ROUTES
# ─────────────────────────────────────────

@app.get("/reviews")
def get_reviews():
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM weekly_reviews ORDER BY week_start DESC").fetchall()
        return [dict(r) for r in rows]

@app.get("/reviews/{week_start}")
def get_review(week_start: str):
    with get_db() as conn:
        row = conn.execute("SELECT * FROM weekly_reviews WHERE week_start=?", (week_start,)).fetchone()
        if not row:
            return {}
        return dict(row)

@app.put("/reviews/{week_start}")
def upsert_review(week_start: str, review: WeeklyReviewIn):
    with get_db() as conn:
        conn.execute("""
            INSERT INTO weekly_reviews (week_start, wins, blockers, learnings, rating)
            VALUES (?,?,?,?,?)
            ON CONFLICT(week_start) DO UPDATE SET
                wins=excluded.wins, blockers=excluded.blockers,
                learnings=excluded.learnings, rating=excluded.rating
        """, (week_start, review.wins, review.blockers, review.learnings, review.rating))
        conn.commit()
        row = conn.execute("SELECT * FROM weekly_reviews WHERE week_start=?", (week_start,)).fetchone()
        return dict(row)

# ─────────────────────────────────────────
# META
# ─────────────────────────────────────────

@app.get("/projects")
def get_projects():
    with get_db() as conn:
        rows = conn.execute("SELECT DISTINCT project FROM tasks WHERE project != '' ORDER BY project").fetchall()
        return [r["project"] for r in rows]

@app.get("/health")
def health():
    return {"status": "ok", "db": DB_PATH}

if __name__ == "__main__":
    import uvicorn
    print("\n  TaskFlow API running → http://localhost:8000")
    print("  Docs → http://localhost:8000/docs\n")
    uvicorn.run(app, host="0.0.0.0", port=8000)
# Monkey-patch: normalize work_area on create/update (already handled in frontend but double-safe)