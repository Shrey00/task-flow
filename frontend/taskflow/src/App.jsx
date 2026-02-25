import { useState, useEffect, useCallback, useRef } from "react";

// ─── CONFIG ───────────────────────────────────────────────────────────────────
const API = "http://localhost:8000";

const TYPES      = ["Feature","Bug","Research","Meeting","Admin","Learning","Review","Planning"];
const WORK_AREAS = ["Development","Design","Marketing/Content","Leadership","Operations","Strategy","Other"];
const STATUSES   = ["Todo","In Progress","Done","Blocked","Skipped"];
const PRIORITIES = ["Low","Medium","High","Critical"];
const VIEWS      = ["Today","All Tasks","Timeline","Analytics","Weekly Review"];
const RECUR_OPTS = [{ v: null, l: "No recurrence" },{ v:"daily",l:"Daily" },{ v:"weekly",l:"Weekly" },{ v:"monthly",l:"Monthly (same day)" }];
const WEEKDAYS   = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

const STATUS_CLR  = { "Todo":"#94a3b8","In Progress":"#f59e0b","Done":"#10b981","Blocked":"#ef4444","Skipped":"#4b5563" };
const PRIORITY_CLR= { "Low":"#64748b","Medium":"#3b82f6","High":"#f59e0b","Critical":"#ef4444" };
const AREA_CLR    = { "Development":"#818cf8","Design":"#f472b6","Marketing/Content":"#fb923c","Leadership":"#a78bfa","Operations":"#34d399","Strategy":"#60a5fa","Other":"#94a3b8" };
const TYPE_ICON   = { "Feature":"⚡","Bug":"🐛","Research":"🔬","Meeting":"💬","Admin":"📋","Learning":"📚","Review":"👁","Planning":"🗺" };

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const toMin = t => { if (!t) return 0; const [h,m]=t.split(":").map(Number); return h*60+m; };
const pad   = n => String(n).padStart(2,"0");
const today = () => new Date().toISOString().split("T")[0];
const mondayOf = (dateStr) => {
  const d = new Date(dateStr + "T00:00:00");
  const day = d.getDay(); const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff); return d.toISOString().split("T")[0];
};
const addDays = (dateStr, n) => {
  const d = new Date(dateStr + "T00:00:00"); d.setDate(d.getDate()+n); return d.toISOString().split("T")[0];
};
const fmtDate = d => { const dt=new Date(d+"T00:00:00"); return dt.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"}); };
const durMin  = (s,e) => { if(!s||!e) return null; const d=toMin(e)-toMin(s); return d>0?d:null; };
const fmtDur  = m => m>=60 ? `${(m/60).toFixed(1).replace(/\.0$/,"")}h` : `${m}m`;

// ─── API HELPERS ──────────────────────────────────────────────────────────────
async function apiFetch(path, opts={}) {
  try {
    const res = await fetch(API+path, { headers:{"Content-Type":"application/json"}, ...opts });
    if (!res.ok) throw new Error(`${res.status}`);
    return await res.json();
  } catch(e) {
    console.error("API error", path, e);
    throw e;
  }
}

// ─── DEFAULT FORM ─────────────────────────────────────────────────────────────
const blankTask = (overrides={}) => ({
  title:"", project:"", module:"", task_type:"Feature", work_area:"Development",
  priority:"Medium", status:"Todo", date:today(),
  planned_start:"", planned_end:"", actual_start:"", actual_end:"",
  time_block_success:null, effort:"", notes:"", tags:"",
  parent_id:null, recurring:null, recurring_days:null,
  ...overrides
});

// ─── STYLES ───────────────────────────────────────────────────────────────────
const S = {
  input: { background:"#0d0d14", border:"1px solid #252535", color:"#e2e8f0", padding:"7px 10px", borderRadius:6, fontSize:13, width:"100%", fontFamily:"'DM Mono',monospace", boxSizing:"border-box", outline:"none" },
  label: { fontSize:11, color:"#4b5563", marginBottom:5, fontFamily:"'DM Mono',monospace", display:"block", textTransform:"uppercase", letterSpacing:.5 },
  btn:   (active,col="#a78bfa") => ({ background:active?col+"22":"transparent", border:`1px solid ${active?col:"#252535"}`, color:active?col:"#64748b", padding:"5px 14px", borderRadius:6, cursor:"pointer", fontSize:12, fontFamily:"'DM Mono',monospace", transition:"all .15s" }),
};

// ─── APP ──────────────────────────────────────────────────────────────────────
export default function App() {
  const [tasks,   setTasks]   = useState([]);
  const [projects,setProjects]= useState([]);
  const [view,    setView]    = useState("Today");
  const [selDate, setSelDate] = useState(today());
  const [weekStart,setWeekStart] = useState(mondayOf(today()));
  const [modal,   setModal]   = useState(null);   // null | { mode:"new"|"edit", task }
  const [form,    setForm]    = useState(blankTask());
  const [filter,  setFilter]  = useState({ project:"", status:"", search:"" });
  const [loading, setLoading] = useState(false);
  const [apiOk,   setApiOk]   = useState(null);   // null=checking, true, false
  const [weekReview, setWeekReview] = useState({ wins:"", blockers:"", learnings:"", rating:null });
  const [reviewSaved, setReviewSaved] = useState(false);
  const [analytics, setAnalytics] = useState([]);
  const [projStats, setProjStats] = useState({});

  // ── Load tasks ──
  const loadTasks = useCallback(async (params={}) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams(params).toString();
      const data = await apiFetch(`/tasks${qs?"?"+qs:""}`);
      setTasks(data);
    } catch { /* handled */ }
    setLoading(false);
  }, []);

  const loadProjects = useCallback(async () => {
    try { const d = await apiFetch("/projects"); setProjects(d); } catch {}
  }, []);

  // ── Health check ──
  useEffect(() => {
    apiFetch("/health").then(() => setApiOk(true)).catch(() => setApiOk(false));
  }, []);

  // ── Refresh on view / date change ──
  useEffect(() => {
    if (view === "Today") loadTasks({ date: selDate });
    else if (view === "All Tasks") loadTasks(Object.fromEntries(Object.entries(filter).filter(([,v])=>v)));
    else if (view === "Timeline") loadTasks({ date: selDate });
    else if (view === "Weekly Review") {
      loadWeekTasks();
      loadReview();
    } else if (view === "Analytics") {
      loadAnalytics();
    }
    loadProjects();
  }, [view, selDate, weekStart]);

  const loadWeekTasks = async () => {
    const all = [];
    for (let i=0;i<7;i++) all.push(apiFetch(`/tasks?date=${addDays(weekStart,i)}`));
    const results = await Promise.all(all.map(p=>p.catch(()=>[])));
    setTasks(results.flat());
  };

  const loadAnalytics = async () => {
    try {
      const [week, proj] = await Promise.all([
        apiFetch(`/analytics/week?start=${weekStart}`),
        apiFetch("/analytics/projects")
      ]);
      setAnalytics(week);
      setProjStats(proj);
    } catch {}
  };

  const loadReview = async () => {
    try {
      const d = await apiFetch(`/reviews/${weekStart}`);
      setWeekReview({ wins:d.wins||"", blockers:d.blockers||"", learnings:d.learnings||"", rating:d.rating||null });
    } catch {}
  };

  // ── CRUD ──
  const saveTask = async () => {
    if (!form.title.trim()) return;
    try {
      if (modal?.mode === "edit") {
        await apiFetch(`/tasks/${modal.task.id}`, { method:"PATCH", body:JSON.stringify(form) });
      } else {
        await apiFetch("/tasks", { method:"POST", body:JSON.stringify(form) });
      }
      setModal(null);
      if (view==="Today"||view==="Timeline") loadTasks({date:selDate});
      else if (view==="All Tasks") loadTasks(Object.fromEntries(Object.entries(filter).filter(([,v])=>v)));
      else if (view==="Weekly Review") loadWeekTasks();
      loadProjects();
    } catch {}
  };

  const deleteTask = async (id) => {
    await apiFetch(`/tasks/${id}`, { method:"DELETE" });
    setModal(null);
    if (view==="Today"||view==="Timeline") loadTasks({date:selDate});
    else loadTasks(Object.fromEntries(Object.entries(filter).filter(([,v])=>v)));
  };

  const patchStatus = async (id, status) => {
    await apiFetch(`/tasks/${id}`, { method:"PATCH", body:JSON.stringify({status}) });
    setTasks(ts => ts.map(t => t.id===id ? {...t, status} : t));
  };

  const saveReview = async () => {
    await apiFetch(`/reviews/${weekStart}`, { method:"PUT", body:JSON.stringify({week_start:weekStart,...weekReview}) });
    setReviewSaved(true); setTimeout(()=>setReviewSaved(false),2000);
  };

  // ── Open modal ──
  const openNew  = (overrides={}) => { setForm(blankTask({date:selDate,...overrides})); setModal({mode:"new"}); };
  const openEdit = (task)          => { setForm({...task}); setModal({mode:"edit",task}); };

  // ── Derived ──
  const todayList    = tasks.filter(t => t.date===selDate && !t.parent_id);
  const timelineList = tasks.filter(t => t.date===selDate && t.planned_start).sort((a,b)=>toMin(a.planned_start)-toMin(b.planned_start));
  const allFiltered  = tasks;

  const todayDone  = todayList.filter(t=>t.status==="Done").length;
  const weekDays   = Array.from({length:7},(_,i)=>addDays(weekStart,i));

  return (
    <div style={{fontFamily:"'DM Mono','Courier New',monospace",background:"#07070f",minHeight:"100vh",color:"#e2e8f0"}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Syne:wght@600;700;800&display=swap');
        * { box-sizing:border-box; }
        ::-webkit-scrollbar{width:6px;height:6px} ::-webkit-scrollbar-track{background:#0d0d14} ::-webkit-scrollbar-thumb{background:#252535;border-radius:3px}
        input[type=date],input[type=time]{color-scheme:dark}
        select option{background:#13131f}
        .task-row:hover{background:#111120!important}
        .nav-btn:hover{color:#a78bfa!important}
      `}</style>

      {/* ── HEADER ── */}
      <header style={{borderBottom:"1px solid #141425",padding:"0 24px",display:"flex",alignItems:"center",gap:20,height:52,position:"sticky",top:0,background:"#07070fdd",backdropFilter:"blur(12px)",zIndex:100}}>
        <div style={{fontFamily:"'Syne',sans-serif",fontWeight:800,fontSize:17,color:"#a78bfa",letterSpacing:-1,flexShrink:0}}>◈ TaskFlow</div>
        <nav style={{display:"flex",gap:2}}>
          {VIEWS.map(v=>(
            <button key={v} className="nav-btn" onClick={()=>setView(v)} style={{background:view===v?"#16162a":"transparent",border:view===v?"1px solid #a78bfa33":"1px solid transparent",color:view===v?"#a78bfa":"#4b5563",padding:"4px 14px",borderRadius:6,cursor:"pointer",fontSize:12,fontFamily:"'DM Mono',monospace",transition:"all .15s"}}>{v}</button>
          ))}
        </nav>
        <div style={{marginLeft:"auto",display:"flex",gap:10,alignItems:"center"}}>
          {apiOk===false && <span style={{fontSize:11,color:"#ef4444",background:"#ef444411",padding:"3px 8px",borderRadius:4}}>⚠ Backend offline</span>}
          {apiOk===true  && <span style={{fontSize:11,color:"#10b98188"}}>● connected</span>}
          <span style={{fontSize:12,color:"#334155"}}>{view==="Today"?`${todayDone}/${todayList.length} done`:""}</span>
          <button onClick={()=>openNew()} style={{background:"#a78bfa",color:"#07070f",border:"none",padding:"6px 16px",borderRadius:6,cursor:"pointer",fontWeight:700,fontSize:12,fontFamily:"'Syne',sans-serif"}}>+ New Task</button>
        </div>
      </header>

      <main style={{padding:"20px 24px",maxWidth:1280,margin:"0 auto"}}>

        {/* ═══ TODAY ═══ */}
        {view==="Today" && (
          <>
            <Toolbar date={selDate} onDateChange={setSelDate} tasks={todayList} onNew={openNew} />
            {loading && <Spinner/>}
            {!loading && todayList.length===0 && <Empty onNew={()=>openNew()}/>}
            {todayList.map(t=>(
              <TaskCard key={t.id} task={t} subtasks={tasks.filter(s=>s.parent_id===t.id)} onEdit={openEdit} onStatusChange={patchStatus} onAddSub={()=>openNew({parent_id:t.id,project:t.project,date:t.date})} />
            ))}
          </>
        )}

        {/* ═══ ALL TASKS ═══ */}
        {view==="All Tasks" && (
          <>
            <div style={{display:"flex",gap:10,marginBottom:18,flexWrap:"wrap",alignItems:"center"}}>
              <input placeholder="Search…" value={filter.search} onChange={e=>setFilter({...filter,search:e.target.value})}
                style={{...S.input,width:200}} />
              <select value={filter.project} onChange={e=>setFilter({...filter,project:e.target.value})} style={{...S.input,width:160}}>
                <option value="">All Projects</option>
                {projects.map(p=><option key={p} value={p}>{p}</option>)}
              </select>
              <select value={filter.status} onChange={e=>setFilter({...filter,status:e.target.value})} style={{...S.input,width:140}}>
                <option value="">All Statuses</option>
                {STATUSES.map(s=><option key={s} value={s}>{s}</option>)}
              </select>
              <button onClick={()=>loadTasks(Object.fromEntries(Object.entries(filter).filter(([,v])=>v)))}
                style={{...S.btn(true,"#a78bfa"),padding:"7px 16px"}}>Apply</button>
              <span style={{marginLeft:"auto",color:"#334155",fontSize:12}}>{tasks.length} tasks</span>
            </div>
            <div style={{overflowX:"auto"}}>
              <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
                <thead>
                  <tr style={{borderBottom:"1px solid #141425",color:"#334155"}}>
                    {["Title","Project","Module","Type","Work Area","Priority","Status","Date","Planned","Actual","⏱",""].map(h=>(
                      <th key={h} style={{padding:"7px 10px",textAlign:"left",fontWeight:400,whiteSpace:"nowrap",fontSize:11}}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tasks.map(t=>(
                    <tr key={t.id} className="task-row" style={{borderBottom:"1px solid #0f0f1e",cursor:"pointer"}} onClick={()=>openEdit(t)}>
                      <td style={{padding:"8px 10px",maxWidth:200}}>
                        <span style={{color:t.status==="Done"?"#334155":"#c4c9d4",textDecoration:t.status==="Done"?"line-through":"none",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",display:"block"}}>
                          {t.parent_id&&<span style={{color:"#252535"}}>└ </span>}{t.title}
                        </span>
                      </td>
                      <td style={{padding:"8px 10px",color:"#a78bfa",whiteSpace:"nowrap"}}>{t.project}</td>
                      <td style={{padding:"8px 10px",color:"#334155",whiteSpace:"nowrap"}}>{t.module}</td>
                      <td style={{padding:"8px 10px",whiteSpace:"nowrap"}}>{TYPE_ICON[t.task_type]} {t.task_type}</td>
                      <td style={{padding:"8px 10px"}}>
                        <span style={{color:AREA_CLR[t.work_area]||"#94a3b8",fontSize:11,background:(AREA_CLR[t.work_area]||"#94a3b8")+"18",padding:"2px 7px",borderRadius:4,whiteSpace:"nowrap"}}>{t.work_area}</span>
                      </td>
                      <td style={{padding:"8px 10px",color:PRIORITY_CLR[t.priority],whiteSpace:"nowrap"}}>● {t.priority}</td>
                      <td style={{padding:"8px 10px",color:STATUS_CLR[t.status],whiteSpace:"nowrap"}}>■ {t.status}</td>
                      <td style={{padding:"8px 10px",color:"#334155",whiteSpace:"nowrap"}}>{t.date}</td>
                      <td style={{padding:"8px 10px",color:"#334155",fontSize:11,whiteSpace:"nowrap"}}>{t.planned_start&&`${t.planned_start}–${t.planned_end}`}</td>
                      <td style={{padding:"8px 10px",color:"#334155",fontSize:11,whiteSpace:"nowrap"}}>{t.actual_start&&`${t.actual_start}–${t.actual_end||"?"}`}</td>
                      <td style={{padding:"8px 10px",fontSize:13}}>{t.time_block_success===true?"✅":t.time_block_success===false?"❌":""}</td>
                      <td style={{padding:"8px 10px"}}><span style={{color:"#334155",fontSize:11}}>›</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ═══ TIMELINE ═══ */}
        {view==="Timeline" && (
          <>
            <Toolbar date={selDate} onDateChange={setSelDate} tasks={tasks.filter(t=>t.date===selDate)} onNew={openNew} />
            <TimelineView tasks={timelineList} onEdit={openEdit} />
          </>
        )}

        {/* ═══ ANALYTICS ═══ */}
        {view==="Analytics" && (
          <>
            <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:20}}>
              <button onClick={()=>{const w=addDays(weekStart,-7);setWeekStart(w);}} style={S.btn(false)}>← Prev</button>
              <span style={{fontSize:13,color:"#64748b"}}>{fmtDate(weekStart)} — {fmtDate(addDays(weekStart,6))}</span>
              <button onClick={()=>{const w=addDays(weekStart,7);setWeekStart(w);loadAnalytics();}} style={S.btn(false)}>Next →</button>
              <button onClick={loadAnalytics} style={S.btn(true)}>Refresh</button>
            </div>
            <AnalyticsView analytics={analytics} projStats={projStats} />
          </>
        )}

        {/* ═══ WEEKLY REVIEW ═══ */}
        {view==="Weekly Review" && (
          <>
            <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:20}}>
              <button onClick={()=>{setWeekStart(addDays(weekStart,-7));}} style={S.btn(false)}>← Prev</button>
              <span style={{fontSize:13,color:"#64748b",fontFamily:"'Syne',sans-serif",fontWeight:600}}>Week of {fmtDate(weekStart)}</span>
              <button onClick={()=>setWeekStart(addDays(weekStart,7))} style={S.btn(false)}>Next →</button>
            </div>
            <WeeklyReview weekDays={weekDays} tasks={tasks} review={weekReview} setReview={setWeekReview} onSave={saveReview} saved={reviewSaved} onEdit={openEdit} onNew={openNew} />
          </>
        )}
      </main>

      {/* ═══ MODAL ═══ */}
      {modal && (
        <Modal form={form} setForm={setForm} mode={modal.mode} onSave={saveTask} onDelete={modal.mode==="edit"?()=>deleteTask(modal.task.id):null} onClose={()=>setModal(null)} projects={projects} />
      )}
    </div>
  );
}

// ─── TOOLBAR ─────────────────────────────────────────────────────────────────
function Toolbar({date,onDateChange,tasks,onNew}) {
  return (
    <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:18,flexWrap:"wrap"}}>
      <input type="date" value={date} onChange={e=>onDateChange(e.target.value)}
        style={{...S.input,width:"auto"}} />
      <div style={{display:"flex",gap:6}}>
        {STATUSES.map(s=>(
          <span key={s} style={{fontSize:11,color:STATUS_CLR[s],background:STATUS_CLR[s]+"18",padding:"3px 8px",borderRadius:4}}>
            {tasks.filter(t=>t.status===s).length} {s}
          </span>
        ))}
      </div>
    </div>
  );
}

// ─── EMPTY ────────────────────────────────────────────────────────────────────
function Empty({onNew}) {
  return (
    <div style={{textAlign:"center",padding:"64px 0",color:"#1e1e2e"}}>
      <div style={{fontSize:48,marginBottom:12,opacity:.4}}>◻</div>
      <div style={{fontFamily:"'Syne',sans-serif",fontSize:15,color:"#334155"}}>No tasks for this day</div>
      <button onClick={onNew} style={{marginTop:16,background:"transparent",border:"1px solid #a78bfa44",color:"#a78bfa",padding:"8px 20px",borderRadius:6,cursor:"pointer",fontSize:12}}>Add first task</button>
    </div>
  );
}

// ─── SPINNER ──────────────────────────────────────────────────────────────────
function Spinner() {
  return <div style={{textAlign:"center",padding:40,color:"#334155",fontSize:13}}>Loading…</div>;
}

// ─── TASK CARD ────────────────────────────────────────────────────────────────
function TaskCard({task,subtasks,onEdit,onStatusChange,onAddSub}) {
  const [open,setOpen] = useState(false);
  const dur = durMin(task.planned_start,task.planned_end);
  const actDur = durMin(task.actual_start,task.actual_end);

  return (
    <div style={{background:"#0f0f1e",border:"1px solid #141425",borderRadius:10,marginBottom:6,overflow:"hidden"}}>
      <div style={{padding:"11px 14px",display:"flex",alignItems:"center",gap:12}}>
        {/* Status toggle */}
        <button title={`Status: ${task.status} — click to advance`} onClick={()=>{const i=STATUSES.indexOf(task.status);onStatusChange(task.id,STATUSES[(i+1)%STATUSES.length]);}}
          style={{background:"transparent",border:"none",cursor:"pointer",padding:0,flexShrink:0}}>
          <div style={{width:11,height:11,borderRadius:"50%",background:STATUS_CLR[task.status],boxShadow:`0 0 7px ${STATUS_CLR[task.status]}88`}}/>
        </button>

        <div style={{flex:1,minWidth:0}}>
          <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap"}}>
            <span style={{fontFamily:"'Syne',sans-serif",fontWeight:600,fontSize:13,color:task.status==="Done"?"#334155":"#dde2f0",textDecoration:task.status==="Done"?"line-through":"none"}}>
              {task.title}
            </span>
            <span style={{fontSize:12}}>{TYPE_ICON[task.task_type]}</span>
            {task.work_area && <span style={{fontSize:10,color:AREA_CLR[task.work_area]||"#94a3b8",background:(AREA_CLR[task.work_area]||"#94a3b8")+"18",padding:"1px 6px",borderRadius:4}}>{task.work_area}</span>}
            {task.project   && <span style={{fontSize:10,color:"#a78bfa",background:"#a78bfa18",padding:"1px 6px",borderRadius:4}}>{task.project}{task.module&&` › ${task.module}`}</span>}
            {task.priority!=="Medium" && <span style={{fontSize:10,color:PRIORITY_CLR[task.priority]}}>● {task.priority}</span>}
            {task.effort    && <span style={{fontSize:10,color:"#334155"}}>est. {task.effort}</span>}
            {task.tags && task.tags.split(",").filter(Boolean).map(t=>(
              <span key={t} style={{fontSize:10,color:"#252535",background:"#141425",padding:"1px 6px",borderRadius:4}}>{t.trim()}</span>
            ))}
          </div>
          {task.planned_start && (
            <div style={{fontSize:11,color:"#334155",marginTop:3,display:"flex",gap:10,flexWrap:"wrap"}}>
              <span>📅 {task.planned_start}–{task.planned_end}{dur&&` (${fmtDur(dur)} planned)`}</span>
              {task.actual_start && <span style={{color:actDur&&dur&&Math.abs(actDur-dur)>15?"#f59e0b":"#64748b"}}>⏱ actual {task.actual_start}–{task.actual_end||"?"}{actDur&&` (${fmtDur(actDur)})`}</span>}
              {task.time_block_success===true  && <span style={{color:"#10b981"}}>✅ on time</span>}
              {task.time_block_success===false && <span style={{color:"#ef4444"}}>❌ missed block</span>}
              {task.recurring && task.recurring!=="instance" && <span style={{color:"#818cf8"}}>↺ {task.recurring}</span>}
            </div>
          )}
        </div>

        <div style={{display:"flex",gap:5,flexShrink:0}}>
          {subtasks.length>0 && <button onClick={()=>setOpen(!open)} style={{...S.btn(open),padding:"3px 8px",fontSize:11}}>{open?"▲":`▼${subtasks.length}`}</button>}
          <button onClick={onAddSub}  style={{...S.btn(false),padding:"3px 8px",fontSize:11}}>+sub</button>
          <button onClick={()=>onEdit(task)} style={{...S.btn(false),padding:"3px 8px",fontSize:11}}>edit</button>
        </div>
      </div>

      {task.notes && <div style={{padding:"0 14px 10px 36px",fontSize:11,color:"#334155",fontStyle:"italic",lineHeight:1.5}}>{task.notes}</div>}

      {open && subtasks.map(sub=>(
        <div key={sub.id} style={{borderTop:"1px solid #0d0d18",padding:"9px 14px 9px 36px",display:"flex",alignItems:"center",gap:10}}>
          <div style={{width:8,height:8,borderRadius:"50%",background:STATUS_CLR[sub.status],flexShrink:0}}/>
          <span style={{flex:1,fontSize:12,color:sub.status==="Done"?"#334155":"#c4c9d4",textDecoration:sub.status==="Done"?"line-through":"none"}}>{sub.title}</span>
          {sub.work_area && <span style={{fontSize:10,color:AREA_CLR[sub.work_area]||"#94a3b8"}}>{sub.work_area}</span>}
          <span style={{fontSize:10,color:STATUS_CLR[sub.status]}}>{sub.status}</span>
          <button onClick={()=>onEdit(sub)} style={{...S.btn(false),padding:"2px 8px",fontSize:10}}>edit</button>
        </div>
      ))}
    </div>
  );
}

// ─── TIMELINE VIEW ────────────────────────────────────────────────────────────
function TimelineView({tasks,onEdit}) {
  const hours = Array.from({length:17},(_,i)=>i+7);
  return (
    <div style={{display:"flex",gap:0}}>
      <div style={{width:46,flexShrink:0}}>
        <div style={{height:24}}/>
        {hours.map(h=><div key={h} style={{height:64,borderTop:"1px solid #0f0f1e",paddingTop:3,color:"#252535",fontSize:10}}>{pad(h)}:00</div>)}
      </div>
      <div style={{flex:1,position:"relative",paddingLeft:8}}>
        <div style={{height:24,fontSize:11,color:"#334155"}}>Drag blocks by editing task times</div>
        {hours.map(h=><div key={h} style={{height:64,borderTop:"1px solid #0f0f1e"}}/>)}
        {tasks.map(task=>{
          const s=toMin(task.planned_start), e=toMin(task.planned_end)||s+30;
          const top=((s-7*60)/60)*64+24;
          const height=Math.max(((e-s)/60)*64,22);
          const col=AREA_CLR[task.work_area]||"#a78bfa";
          return (
            <div key={task.id} onClick={()=>onEdit(task)} style={{
              position:"absolute",left:0,right:6,top,height,
              background:task.time_block_success===true?`${col}22`:task.time_block_success===false?"#ef444420":`${col}18`,
              border:`1px solid ${task.time_block_success===true?col:task.time_block_success===false?"#ef4444":`${col}66`}`,
              borderRadius:6,padding:"3px 8px",cursor:"pointer",overflow:"hidden",display:"flex",alignItems:"flex-start",gap:5
            }}>
              <span style={{fontSize:11,flexShrink:0}}>{TYPE_ICON[task.task_type]}</span>
              <div style={{overflow:"hidden"}}>
                <div style={{fontSize:12,color:"#dde2f0",fontFamily:"'Syne',sans-serif",fontWeight:600,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{task.title}</div>
                {height>36&&<div style={{fontSize:10,color:"#334155"}}>{task.planned_start}–{task.planned_end} · {task.work_area}</div>}
              </div>
            </div>
          );
        })}
        {tasks.length===0&&<div style={{position:"absolute",top:80,left:16,color:"#1e1e2e",fontSize:13}}>No time-blocked tasks for this day.</div>}
      </div>
    </div>
  );
}

// ─── ANALYTICS VIEW ───────────────────────────────────────────────────────────
function AnalyticsView({analytics,projStats}) {
  if (!analytics.length) return <Spinner/>;
  const totDone  = analytics.reduce((s,d)=>s+d.done,0);
  const totTotal = analytics.reduce((s,d)=>s+d.total,0);
  const totPMin  = analytics.reduce((s,d)=>s+d.planned_mins,0);
  const totAMin  = analytics.reduce((s,d)=>s+d.actual_mins,0);
  const maxH     = Math.max(...analytics.map(d=>Math.max(d.total,1)));
  const DAY      = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

  return (
    <div style={{display:"grid",gap:16}}>
      {/* KPIs */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12}}>
        {[{l:"Tasks Completed",v:`${totDone}/${totTotal}`,c:"#10b981"},{l:"Completion Rate",v:totTotal?`${Math.round(totDone/totTotal*100)}%`:"—",c:"#a78bfa"},{l:"Planned Time",v:totPMin?fmtDur(totPMin):"—",c:"#3b82f6"},{l:"Actual Time",v:totAMin?fmtDur(totAMin):"—",c:totAMin>totPMin?"#f59e0b":"#10b981"}].map(k=>(
          <div key={k.l} style={{background:"#0f0f1e",border:"1px solid #141425",borderRadius:10,padding:"14px 18px"}}>
            <div style={{fontSize:11,color:"#334155",marginBottom:6}}>{k.l}</div>
            <div style={{fontFamily:"'Syne',sans-serif",fontWeight:700,fontSize:26,color:k.c}}>{k.v}</div>
          </div>
        ))}
      </div>

      {/* Daily bars + est vs actual */}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14}}>
        {/* Completion bars */}
        <div style={{background:"#0f0f1e",border:"1px solid #141425",borderRadius:10,padding:18}}>
          <div style={{fontFamily:"'Syne',sans-serif",fontWeight:700,fontSize:13,marginBottom:16}}>Daily Completion</div>
          <div style={{display:"flex",gap:8,alignItems:"flex-end",height:110}}>
            {analytics.map((d,i)=>{
              const pct=d.total>0?d.done/d.total:0;
              return (
                <div key={d.date} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:4}}>
                  <span style={{fontSize:10,color:"#334155"}}>{d.done}/{d.total}</span>
                  <div style={{width:"100%",background:"#141425",borderRadius:4,height:80,display:"flex",flexDirection:"column-reverse"}}>
                    <div style={{height:`${pct*100}%`,background:pct>=1?"#10b981":pct>=0.5?"#a78bfa":"#f59e0b",borderRadius:4,minHeight:d.done>0?3:0,transition:"height .4s"}}/>
                  </div>
                  <span style={{fontSize:10,color:"#334155"}}>{DAY[i]}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Est vs Actual */}
        <div style={{background:"#0f0f1e",border:"1px solid #141425",borderRadius:10,padding:18}}>
          <div style={{fontFamily:"'Syne',sans-serif",fontWeight:700,fontSize:13,marginBottom:16}}>Time: Planned vs Actual</div>
          <div style={{display:"flex",gap:8,alignItems:"flex-end",height:110}}>
            {analytics.map((d,i)=>{
              const maxM=Math.max(...analytics.map(a=>Math.max(a.planned_mins,a.actual_mins,1)));
              const ph=(d.planned_mins/maxM)*80, ah=(d.actual_mins/maxM)*80;
              return (
                <div key={d.date} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:4}}>
                  <div style={{width:"100%",background:"#141425",borderRadius:4,height:80,display:"flex",alignItems:"flex-end",gap:2,padding:"0 2px"}}>
                    <div title="Planned" style={{flex:1,height:ph||2,background:"#818cf8",borderRadius:"3px 3px 0 0",minHeight:d.planned_mins>0?3:0}}/>
                    <div title="Actual"  style={{flex:1,height:ah||2,background:d.actual_mins>d.planned_mins?"#f59e0b":"#10b981",borderRadius:"3px 3px 0 0",minHeight:d.actual_mins>0?3:0}}/>
                  </div>
                  <span style={{fontSize:10,color:"#334155"}}>{DAY[i]}</span>
                </div>
              );
            })}
          </div>
          <div style={{display:"flex",gap:12,marginTop:10,fontSize:10,color:"#334155"}}>
            <span><span style={{color:"#818cf8"}}>■</span> Planned</span>
            <span><span style={{color:"#10b981"}}>■</span> Actual (under)</span>
            <span><span style={{color:"#f59e0b"}}>■</span> Actual (over)</span>
          </div>
        </div>
      </div>

      {/* Time block success */}
      <div style={{background:"#0f0f1e",border:"1px solid #141425",borderRadius:10,padding:18}}>
        <div style={{fontFamily:"'Syne',sans-serif",fontWeight:700,fontSize:13,marginBottom:14}}>Time Block Success Rate</div>
        <div style={{display:"flex",gap:12,flexWrap:"wrap"}}>
          {analytics.map((d,i)=>{
            const pct=d.tb_planned>0?d.tb_success/d.tb_planned:null;
            return (
              <div key={d.date} style={{display:"flex",alignItems:"center",gap:8,flex:"1 0 200px"}}>
                <span style={{width:28,fontSize:11,color:"#334155"}}>{DAY[i]}</span>
                <div style={{flex:1,height:8,background:"#141425",borderRadius:4,overflow:"hidden"}}>
                  {pct!==null&&<div style={{height:"100%",width:`${pct*100}%`,background:pct>=.8?"#10b981":pct>=.5?"#f59e0b":"#ef4444",borderRadius:4}}/>}
                </div>
                <span style={{fontSize:11,color:"#334155",width:40,textAlign:"right"}}>{pct!==null?`${d.tb_success}/${d.tb_planned}`:"—"}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Projects */}
      <div style={{background:"#0f0f1e",border:"1px solid #141425",borderRadius:10,padding:18}}>
        <div style={{fontFamily:"'Syne',sans-serif",fontWeight:700,fontSize:13,marginBottom:14}}>Project Progress</div>
        {Object.entries(projStats).filter(([p])=>p!=="—").map(([p,s])=>(
          <div key={p} style={{marginBottom:12}}>
            <div style={{display:"flex",justifyContent:"space-between",fontSize:12,marginBottom:4}}>
              <span style={{color:"#a78bfa"}}>{p}</span>
              <span style={{color:"#334155"}}>{s.done}/{s.total} {s.blocked>0&&<span style={{color:"#ef4444"}}>· {s.blocked} blocked</span>}</span>
            </div>
            <div style={{height:6,background:"#141425",borderRadius:3,overflow:"hidden"}}>
              <div style={{height:"100%",width:`${s.total?s.done/s.total*100:0}%`,background:"#a78bfa",borderRadius:3}}/>
            </div>
          </div>
        ))}
      </div>

      {/* Work area breakdown */}
      <div style={{background:"#0f0f1e",border:"1px solid #141425",borderRadius:10,padding:18}}>
        <div style={{fontFamily:"'Syne',sans-serif",fontWeight:700,fontSize:13,marginBottom:14}}>Work Area — This Week</div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          {(() => {
            const totals={};
            analytics.forEach(d=>Object.entries(d.by_area||{}).forEach(([a,n])=>totals[a]=(totals[a]||0)+n));
            const tot=Object.values(totals).reduce((s,n)=>s+n,0)||1;
            return Object.entries(totals).map(([a,n])=>(
              <div key={a} style={{background:(AREA_CLR[a]||"#94a3b8")+"18",border:`1px solid ${(AREA_CLR[a]||"#94a3b8")}44`,borderRadius:8,padding:"10px 14px",minWidth:100}}>
                <div style={{fontSize:22,fontFamily:"'Syne',sans-serif",fontWeight:700,color:AREA_CLR[a]||"#94a3b8"}}>{n}</div>
                <div style={{fontSize:11,color:"#334155",marginTop:2}}>{a}</div>
                <div style={{fontSize:10,color:(AREA_CLR[a]||"#94a3b8")+"88",marginTop:2}}>{Math.round(n/tot*100)}%</div>
              </div>
            ));
          })()}
        </div>
      </div>
    </div>
  );
}

// ─── WEEKLY REVIEW ────────────────────────────────────────────────────────────
function WeeklyReview({weekDays,tasks,review,setReview,onSave,saved,onEdit,onNew}) {
  const dayTasks = (date) => tasks.filter(t=>t.date===date&&!t.parent_id);
  return (
    <div style={{display:"grid",gap:14}}>
      {/* Day columns */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:8}}>
        {weekDays.map(d=>{
          const dt=dayTasks(d);
          const done=dt.filter(t=>t.status==="Done").length;
          const isToday=d===today();
          return (
            <div key={d} style={{background:"#0f0f1e",border:`1px solid ${isToday?"#a78bfa44":"#141425"}`,borderRadius:10,padding:12,minHeight:180}}>
              <div style={{fontFamily:"'Syne',sans-serif",fontWeight:700,fontSize:11,color:isToday?"#a78bfa":"#334155",marginBottom:2}}>{fmtDate(d).split(",")[0]}</div>
              <div style={{fontSize:10,color:"#252535",marginBottom:8}}>{fmtDate(d).split(",")[1]}</div>
              <div style={{fontSize:10,color:"#334155",marginBottom:8}}>{done}/{dt.length} done</div>
              {dt.slice(0,5).map(t=>(
                <div key={t.id} onClick={()=>onEdit(t)} style={{fontSize:10,color:t.status==="Done"?"#252535":"#64748b",textDecoration:t.status==="Done"?"line-through":"none",marginBottom:4,cursor:"pointer",display:"flex",gap:5,alignItems:"flex-start"}}>
                  <span style={{color:STATUS_CLR[t.status],flexShrink:0}}>■</span>
                  <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t.title}</span>
                </div>
              ))}
              {dt.length>5&&<div style={{fontSize:10,color:"#252535"}}>+{dt.length-5} more</div>}
              <button onClick={()=>onNew({date:d})} style={{marginTop:8,background:"transparent",border:"1px dashed #141425",color:"#252535",width:"100%",padding:"4px 0",borderRadius:5,cursor:"pointer",fontSize:10}}>+ add</button>
            </div>
          );
        })}
      </div>

      {/* Review form */}
      <div style={{background:"#0f0f1e",border:"1px solid #141425",borderRadius:10,padding:20}}>
        <div style={{fontFamily:"'Syne',sans-serif",fontWeight:700,fontSize:14,marginBottom:16}}>Weekly Reflection</div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:14,marginBottom:14}}>
          {[{key:"wins",label:"🏆 Wins",ph:"What went well? Achievements, breakthroughs…"},{key:"blockers",label:"🚧 Blockers",ph:"What slowed you down? What to fix next week?"},{key:"learnings",label:"💡 Learnings",ph:"What did you learn or realize?"}].map(f=>(
            <div key={f.key}>
              <label style={S.label}>{f.label}</label>
              <textarea value={review[f.key]} onChange={e=>setReview({...review,[f.key]:e.target.value})}
                placeholder={f.ph} rows={5}
                style={{...S.input,resize:"vertical",lineHeight:1.6}}/>
            </div>
          ))}
        </div>
        <div style={{display:"flex",alignItems:"center",gap:16}}>
          <label style={{...S.label,margin:0}}>Week Rating:</label>
          {[1,2,3,4,5].map(n=>(
            <button key={n} onClick={()=>setReview({...review,rating:n})} style={{background:review.rating>=n?"#a78bfa22":"transparent",border:`1px solid ${review.rating>=n?"#a78bfa":"#141425"}`,color:review.rating>=n?"#a78bfa":"#252535",width:34,height:34,borderRadius:6,cursor:"pointer",fontSize:16}}>★</button>
          ))}
          <button onClick={onSave} style={{marginLeft:"auto",background:"#a78bfa",color:"#07070f",border:"none",padding:"8px 22px",borderRadius:6,cursor:"pointer",fontWeight:700,fontSize:13,fontFamily:"'Syne',sans-serif"}}>
            {saved?"✓ Saved":"Save Review"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── MODAL ────────────────────────────────────────────────────────────────────
function Modal({form,setForm,mode,onSave,onDelete,onClose,projects}) {
  const F = (k,v) => setForm(f=>({...f,[k]:v}));
  return (
    <div style={{position:"fixed",inset:0,background:"#000000bb",display:"flex",alignItems:"center",justifyContent:"center",zIndex:200,padding:20}} onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div style={{background:"#0d0d14",border:"1px solid #1a1a2e",borderRadius:14,width:"100%",maxWidth:640,maxHeight:"92vh",overflowY:"auto",boxShadow:"0 24px 80px #00000088"}}>
        <div style={{padding:"16px 22px",borderBottom:"1px solid #141425",display:"flex",justifyContent:"space-between",alignItems:"center",position:"sticky",top:0,background:"#0d0d14",zIndex:10}}>
          <span style={{fontFamily:"'Syne',sans-serif",fontWeight:700,fontSize:15}}>{mode==="edit"?"Edit Task":"New Task"}</span>
          <button onClick={onClose} style={{background:"transparent",border:"none",color:"#334155",cursor:"pointer",fontSize:22,lineHeight:1}}>×</button>
        </div>

        <div style={{padding:"18px 22px",display:"grid",gap:13}}>
          {/* Title */}
          <div>
            <label style={S.label}>Title *</label>
            <input value={form.title} onChange={e=>F("title",e.target.value)} autoFocus placeholder="What are you working on?" style={S.input}/>
          </div>

          {/* Project + Module */}
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
            <div>
              <label style={S.label}>Project</label>
              <input value={form.project} onChange={e=>F("project",e.target.value)} list="proj-dl" placeholder="Project name" style={S.input}/>
              <datalist id="proj-dl">{projects.map(p=><option key={p} value={p}/>)}</datalist>
            </div>
            <div>
              <label style={S.label}>Module / Feature</label>
              <input value={form.module} onChange={e=>F("module",e.target.value)} placeholder="e.g. Auth, Dashboard" style={S.input}/>
            </div>
          </div>

          {/* Type + Work Area + Priority */}
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10}}>
            <div>
              <label style={S.label}>Type</label>
              <select value={form.task_type} onChange={e=>F("task_type",e.target.value)} style={S.input}>
                {TYPES.map(t=><option key={t} value={t}>{TYPE_ICON[t]} {t}</option>)}
              </select>
            </div>
            <div>
              <label style={S.label}>Work Area</label>
              <select value={form.work_area} onChange={e=>F("work_area",e.target.value)} style={S.input}>
                {WORK_AREAS.map(a=><option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            <div>
              <label style={S.label}>Priority</label>
              <select value={form.priority} onChange={e=>F("priority",e.target.value)} style={S.input}>
                {PRIORITIES.map(p=><option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>

          {/* Status + Date + Effort */}
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10}}>
            <div>
              <label style={S.label}>Status</label>
              <select value={form.status} onChange={e=>F("status",e.target.value)} style={S.input}>
                {STATUSES.map(s=><option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label style={S.label}>Date</label>
              <input type="date" value={form.date} onChange={e=>F("date",e.target.value)} style={S.input}/>
            </div>
            <div>
              <label style={S.label}>Est. Effort</label>
              <input value={form.effort} onChange={e=>F("effort",e.target.value)} placeholder="2h / 30m / S/M/L" style={S.input}/>
            </div>
          </div>

          {/* Time block section */}
          <div style={{border:"1px solid #141425",borderRadius:8,padding:14}}>
            <div style={{fontSize:12,color:"#a78bfa",marginBottom:12,fontFamily:"'Syne',sans-serif",fontWeight:700}}>⏱ Time Block</div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:10,marginBottom:12}}>
              {[["Planned Start","planned_start"],["Planned End","planned_end"],["Actual Start","actual_start"],["Actual End","actual_end"]].map(([l,k])=>(
                <div key={k}>
                  <label style={S.label}>{l}</label>
                  <input type="time" value={form[k]} onChange={e=>F(k,e.target.value)} style={S.input}/>
                </div>
              ))}
            </div>
            {form.planned_start && (
              <div>
                <label style={S.label}>Did you stick to the block?</label>
                <div style={{display:"flex",gap:8}}>
                  {[{v:true,l:"✅ Yes"},{v:false,l:"❌ No"},{v:null,l:"— Not yet"}].map(opt=>(
                    <button key={String(opt.v)} onClick={()=>F("time_block_success",opt.v)}
                      style={{...S.btn(form.time_block_success===opt.v, opt.v===true?"#10b981":opt.v===false?"#ef4444":"#64748b"),padding:"6px 14px"}}>
                      {opt.l}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Recurring */}
          <div>
            <label style={S.label}>Recurrence</label>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              {RECUR_OPTS.map(o=>(
                <button key={String(o.v)} onClick={()=>F("recurring",o.v)} style={{...S.btn(form.recurring===o.v),padding:"5px 12px"}}>{o.l}</button>
              ))}
            </div>
            {form.recurring==="weekly" && (
              <div style={{marginTop:10}}>
                <label style={S.label}>Repeat on</label>
                <div style={{display:"flex",gap:6}}>
                  {WEEKDAYS.map((d,i)=>{
                    const days=JSON.parse(form.recurring_days||"[]");
                    const active=days.includes(i);
                    return <button key={d} onClick={()=>{
                      const updated=active?days.filter(x=>x!==i):[...days,i];
                      F("recurring_days",JSON.stringify(updated));
                    }} style={{...S.btn(active),width:38,padding:"5px 0"}}>{d}</button>;
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Tags + Notes */}
          <div>
            <label style={S.label}>Tags (comma separated)</label>
            <input value={form.tags} onChange={e=>F("tags",e.target.value)} placeholder="sprint-3, urgent, backend" style={S.input}/>
          </div>
          <div>
            <label style={S.label}>Notes</label>
            <textarea value={form.notes} onChange={e=>F("notes",e.target.value)} placeholder="Context, links, blockers…" rows={3} style={{...S.input,resize:"vertical",lineHeight:1.6}}/>
          </div>
        </div>

        <div style={{padding:"14px 22px",borderTop:"1px solid #141425",display:"flex",gap:10,justifyContent:"flex-end",position:"sticky",bottom:0,background:"#0d0d14"}}>
          {onDelete && <button onClick={onDelete} style={{...S.btn(false,"#ef4444"),marginRight:"auto",padding:"7px 16px"}}>Delete</button>}
          <button onClick={onClose} style={{...S.btn(false),padding:"7px 16px"}}>Cancel</button>
          <button onClick={onSave} style={{background:"#a78bfa",color:"#07070f",border:"none",padding:"7px 22px",borderRadius:6,cursor:"pointer",fontWeight:700,fontSize:13,fontFamily:"'Syne',sans-serif"}}>Save Task</button>
        </div>
      </div>
    </div>
  );
}