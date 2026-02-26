import { useState, useEffect, useCallback } from "react";

const API = "http://localhost:8000";

const TYPES      = ["Feature","Bug","Research","Meeting","Admin","Learning","Review","Planning"];
const WORK_AREAS = ["Dev","Design","Marketing","Leadership","Ops","Strategy","Other"];
const WORK_AREA_FULL = {"Dev":"Development","Design":"Design","Marketing":"Marketing/Content","Leadership":"Leadership","Ops":"Operations","Strategy":"Strategy","Other":"Other"};
const STATUSES   = ["Todo","In Progress","Done","Blocked","Skipped"];
const PRIORITIES = ["Low","Medium","High","Critical"];
const VIEWS      = ["Today","All Tasks","Timeline","Analytics","Weekly Review"];
const RECUR_OPTS = [{v:null,l:"None"},{v:"daily",l:"Daily"},{v:"weekly",l:"Weekly"},{v:"monthly",l:"Monthly"}];
const WEEKDAYS   = ["M","T","W","T","F","S","S"];

const STATUS_CLR   = {"Todo":"#94a3b8","In Progress":"#f59e0b","Done":"#10b981","Blocked":"#ef4444","Skipped":"#4b5563"};
const PRIORITY_CLR = {"Low":"#64748b","Medium":"#3b82f6","High":"#f59e0b","Critical":"#ef4444"};
const AREA_CLR     = {"Dev":"#818cf8","Design":"#f472b6","Marketing":"#fb923c","Leadership":"#a78bfa","Ops":"#34d399","Strategy":"#60a5fa","Other":"#94a3b8"};
const TYPE_ICON    = {"Feature":"⚡","Bug":"🐛","Research":"🔬","Meeting":"💬","Admin":"📋","Learning":"📚","Review":"👁","Planning":"🗺"};
const VIEW_ICON    = {"Today":"◈","All Tasks":"☰","Timeline":"⊞","Analytics":"◑","Weekly Review":"◻"};

const toMin    = t => { if(!t)return 0; const[h,m]=t.split(":").map(Number); return h*60+m; };
const pad      = n => String(n).padStart(2,"0");
const todayStr = () => new Date().toISOString().split("T")[0];
const mondayOf = ds => { const d=new Date(ds+"T00:00:00"),day=d.getDay(),diff=day===0?-6:1-day; d.setDate(d.getDate()+diff); return d.toISOString().split("T")[0]; };
const addDays  = (ds,n) => { const d=new Date(ds+"T00:00:00"); d.setDate(d.getDate()+n); return d.toISOString().split("T")[0]; };
const fmtDate  = d => new Date(d+"T00:00:00").toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"});
const fmtShort = d => new Date(d+"T00:00:00").toLocaleDateString("en-US",{weekday:"short",day:"numeric"});
const durMin   = (s,e) => { if(!s||!e)return null; const d=toMin(e)-toMin(s); return d>0?d:null; };
const fmtDur   = m => m>=60?`${(m/60).toFixed(1).replace(/\.0$/,"")}h`:`${m}m`;

async function apiFetch(path,opts={}) {
  try {
    const res=await fetch(API+path,{headers:{"Content-Type":"application/json"},...opts});
    if(!res.ok) throw new Error(res.status);
    return res.json();
  } catch(e){console.error("API",path,e);throw e;}
}

const blankTask=(o={})=>({
  title:"",project:"",module:"",task_type:"Feature",work_area:"Dev",
  priority:"Medium",status:"Todo",date:todayStr(),
  planned_start:"",planned_end:"",actual_start:"",actual_end:"",
  time_block_success:null,effort:"",notes:"",tags:"",
  parent_id:null,recurring:null,recurring_days:null,...o
});

const inp={background:"#111120",border:"1px solid #1e1e30",color:"#e2e8f0",padding:"10px 12px",borderRadius:8,fontSize:14,width:"100%",fontFamily:"'DM Mono',monospace",boxSizing:"border-box",outline:"none",WebkitAppearance:"none"};
const lbl={fontSize:10,color:"#4b5563",marginBottom:5,fontFamily:"'DM Mono',monospace",display:"block",textTransform:"uppercase",letterSpacing:.6};

function Chips({options,value,onChange,colorMap,size="md"}){
  return(
    <div style={{display:"flex",flexWrap:"wrap",gap:5}}>
      {options.map(o=>{
        const active=value===o,col=colorMap?.[o]||"#a78bfa";
        return(
          <button key={o} type="button" onClick={()=>onChange(o)}
            style={{background:active?col+"28":"transparent",border:`1px solid ${active?col:"#1e1e30"}`,color:active?col:"#4b5563",padding:size==="sm"?"5px 10px":"7px 14px",borderRadius:20,cursor:"pointer",fontSize:size==="sm"?11:12,fontFamily:"'DM Mono',monospace",transition:"all .12s",whiteSpace:"nowrap",lineHeight:1}}>
            {o}
          </button>
        );
      })}
    </div>
  );
}

function TimeRange({start,end,onStart,onEnd,label}){
  return(
    <div>
      {label&&<label style={lbl}>{label}</label>}
      <div style={{display:"flex",alignItems:"center",gap:5}}>
        <input type="time" value={start} onChange={e=>onStart(e.target.value)} style={{...inp,flex:1,padding:"9px 5px",fontSize:13,textAlign:"center"}}/>
        <span style={{color:"#252535",fontSize:10,flexShrink:0}}>→</span>
        <input type="time" value={end} onChange={e=>onEnd(e.target.value)} style={{...inp,flex:1,padding:"9px 5px",fontSize:13,textAlign:"center"}}/>
      </div>
    </div>
  );
}

// ── Task Modal ────────────────────────────────────────────────────────────────
function TaskModal({form,setForm,mode,onSave,onDelete,onClose,projects}){
  const[adv,setAdv]=useState(!!(form.project||form.module||form.tags||form.notes||form.recurring));
  const F=(k,v)=>setForm(f=>({...f,[k]:v}));

  return(
    <div style={{position:"fixed",inset:0,background:"#000000cc",zIndex:300,display:"flex",alignItems:"flex-end",justifyContent:"center"}}
      onClick={e=>e.target===e.currentTarget&&onClose()}>
      <style>{`
        @keyframes slideUp{from{transform:translateY(32px);opacity:0}to{transform:translateY(0);opacity:1}}
        .tf-sheet{animation:slideUp .2s ease;border-radius:18px 18px 0 0;width:100%;max-height:93dvh;overflow-y:auto;background:#0d0d18;border-top:1px solid #1e1e30;}
        @media(min-width:640px){.tf-sheet{border-radius:14px;max-height:88vh;max-width:520px;align-self:center;margin:auto;}}
        input[type=time]::-webkit-calendar-picker-indicator,input[type=date]::-webkit-calendar-picker-indicator{filter:invert(.3)}
      `}</style>
      <div className="tf-sheet" onClick={e=>e.stopPropagation()}>
        <div style={{display:"flex",justifyContent:"center",padding:"10px 0 4px"}}>
          <div style={{width:32,height:4,borderRadius:2,background:"#1e1e30"}}/>
        </div>
        <div style={{padding:"6px 16px 10px",display:"flex",justifyContent:"space-between",alignItems:"center",position:"sticky",top:0,background:"#0d0d18",zIndex:10,borderBottom:"1px solid #111120"}}>
          <span style={{fontFamily:"'Syne',sans-serif",fontWeight:700,fontSize:15,color:"#dde2f0"}}>{mode==="edit"?"Edit Task":"New Task"}</span>
          <button onClick={onClose} style={{background:"#1a1a28",border:"none",color:"#64748b",cursor:"pointer",width:28,height:28,borderRadius:7,fontSize:17,display:"flex",alignItems:"center",justifyContent:"center"}}>×</button>
        </div>

        <div style={{padding:"12px 16px",display:"grid",gap:14}}>

          {/* Title */}
          <input value={form.title} onChange={e=>F("title",e.target.value)} autoFocus
            placeholder="What are you working on?"
            style={{...inp,fontSize:16,padding:"13px 14px",borderColor:form.title?"#a78bfa55":"#1e1e30",borderRadius:10}}/>

          {/* Work Area — most visual, tap to pick */}
          <div>
            <label style={lbl}>Work Area</label>
            <Chips options={Object.keys(WORK_AREA_FULL)} value={form.work_area} onChange={v=>F("work_area",v)} colorMap={AREA_CLR}/>
          </div>

          {/* Type + Priority side by side */}
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
            <div>
              <label style={lbl}>Type</label>
              <Chips options={TYPES} value={form.task_type} onChange={v=>F("task_type",v)} size="sm"/>
            </div>
            <div>
              <label style={lbl}>Priority</label>
              <Chips options={PRIORITIES} value={form.priority} onChange={v=>F("priority",v)} colorMap={PRIORITY_CLR} size="sm"/>
            </div>
          </div>

          {/* Status */}
          <div>
            <label style={lbl}>Status</label>
            <Chips options={STATUSES} value={form.status} onChange={v=>F("status",v)} colorMap={STATUS_CLR} size="sm"/>
          </div>

          {/* Date + Effort */}
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
            <div>
              <label style={lbl}>Date</label>
              <input type="date" value={form.date} onChange={e=>F("date",e.target.value)} style={inp}/>
            </div>
            <div>
              <label style={lbl}>Effort est.</label>
              <input value={form.effort} onChange={e=>F("effort",e.target.value)} placeholder="2h / 30m / M" style={inp}/>
            </div>
          </div>

          {/* Time block */}
          <div style={{background:"#0a0a14",border:"1px solid #1a1a28",borderRadius:10,padding:12}}>
            <div style={{fontSize:11,color:"#a78bfa",marginBottom:10,fontFamily:"'Syne',sans-serif",fontWeight:700,letterSpacing:.5}}>⏱ TIME BLOCK</div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
              <TimeRange start={form.planned_start} end={form.planned_end} onStart={v=>F("planned_start",v)} onEnd={v=>F("planned_end",v)} label="Planned"/>
              <TimeRange start={form.actual_start} end={form.actual_end} onStart={v=>F("actual_start",v)} onEnd={v=>F("actual_end",v)} label="Actual"/>
            </div>
            {form.planned_start&&(
              <div style={{marginTop:10}}>
                <label style={lbl}>Hit the block?</label>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:6}}>
                  {[{v:true,l:"✅ Yes",c:"#10b981"},{v:false,l:"❌ No",c:"#ef4444"},{v:null,l:"— Later",c:"#64748b"}].map(o=>(
                    <button key={String(o.v)} type="button" onClick={()=>F("time_block_success",o.v)}
                      style={{background:form.time_block_success===o.v?o.c+"28":"transparent",border:`1px solid ${form.time_block_success===o.v?o.c:"#1e1e30"}`,color:form.time_block_success===o.v?o.c:"#4b5563",padding:"9px 0",borderRadius:8,cursor:"pointer",fontSize:12,fontFamily:"'DM Mono',monospace"}}>
                      {o.l}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Advanced toggle */}
          <button type="button" onClick={()=>setAdv(!adv)}
            style={{background:"transparent",border:"1px dashed #1a1a28",color:"#334155",padding:"8px",borderRadius:8,cursor:"pointer",fontSize:11,fontFamily:"'DM Mono',monospace",width:"100%",textAlign:"left"}}>
            {adv?"▲ Less":"▼ More"}&nbsp;<span style={{color:"#1e1e30"}}>(project · module · tags · notes · recurrence)</span>
          </button>

          {adv&&(
            <div style={{display:"grid",gap:12}}>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div>
                  <label style={lbl}>Project</label>
                  <input value={form.project} onChange={e=>F("project",e.target.value)} list="proj-dl" placeholder="Project name" style={inp}/>
                  <datalist id="proj-dl">{projects.map(p=><option key={p} value={p}/>)}</datalist>
                </div>
                <div>
                  <label style={lbl}>Module</label>
                  <input value={form.module} onChange={e=>F("module",e.target.value)} placeholder="Auth, Dashboard…" style={inp}/>
                </div>
              </div>
              <div>
                <label style={lbl}>Recurrence</label>
                <Chips options={RECUR_OPTS.map(o=>o.l)} value={RECUR_OPTS.find(o=>o.v===form.recurring)?.l||"None"}
                  onChange={v=>F("recurring",RECUR_OPTS.find(o=>o.l===v)?.v??null)} size="sm"/>
                {form.recurring==="weekly"&&(
                  <div style={{marginTop:8,display:"flex",gap:5}}>
                    {WEEKDAYS.map((d,i)=>{
                      const days=JSON.parse(form.recurring_days||"[]"),act=days.includes(i);
                      return <button key={i} type="button" onClick={()=>F("recurring_days",JSON.stringify(act?days.filter(x=>x!==i):[...days,i]))}
                        style={{width:30,height:30,borderRadius:7,border:`1px solid ${act?"#a78bfa":"#1e1e30"}`,background:act?"#a78bfa22":"transparent",color:act?"#a78bfa":"#4b5563",cursor:"pointer",fontSize:11,fontFamily:"'DM Mono',monospace"}}>{d}</button>;
                    })}
                  </div>
                )}
              </div>
              <div>
                <label style={lbl}>Tags</label>
                <input value={form.tags} onChange={e=>F("tags",e.target.value)} placeholder="sprint-3, urgent" style={inp}/>
              </div>
              <div>
                <label style={lbl}>Notes</label>
                <textarea value={form.notes} onChange={e=>F("notes",e.target.value)} placeholder="Context, links, blockers…" rows={3} style={{...inp,resize:"vertical",lineHeight:1.6}}/>
              </div>
            </div>
          )}
        </div>

        <div style={{padding:"12px 16px 28px",display:"flex",gap:8,position:"sticky",bottom:0,background:"#0d0d18",borderTop:"1px solid #111120"}}>
          {onDelete&&(
            <button type="button" onClick={onDelete} style={{background:"#ef444418",border:"1px solid #ef444433",color:"#ef4444",padding:"0 14px",borderRadius:8,cursor:"pointer",fontSize:15,flexShrink:0}}>🗑</button>
          )}
          <button type="button" onClick={onSave} disabled={!form.title.trim()}
            style={{flex:1,background:form.title.trim()?"#a78bfa":"#1a1a2a",color:form.title.trim()?"#070710":"#334155",border:"none",padding:"13px",borderRadius:8,cursor:form.title.trim()?"pointer":"default",fontWeight:700,fontSize:15,fontFamily:"'Syne',sans-serif",transition:"background .15s"}}>
            {mode==="edit"?"Update Task":"Add Task"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Task Card ─────────────────────────────────────────────────────────────────
function TaskCard({task,subtasks,onEdit,onStatusChange,onAddSub}){
  const[open,setOpen]=useState(false);
  const dur=durMin(task.planned_start,task.planned_end);
  const actDur=durMin(task.actual_start,task.actual_end);
  const aCol=AREA_CLR[task.work_area]||"#94a3b8";
  return(
    <div style={{background:"#0d0d18",border:"1px solid #161626",borderRadius:12,marginBottom:7,overflow:"hidden"}}>
      <div style={{padding:"12px",display:"flex",alignItems:"flex-start",gap:10}}>
        <button type="button" title="Tap to advance status" onClick={()=>{const i=STATUSES.indexOf(task.status);onStatusChange(task.id,STATUSES[(i+1)%STATUSES.length]);}}
          style={{background:"transparent",border:"none",cursor:"pointer",padding:"4px 0",flexShrink:0,marginTop:2}}>
          <div style={{width:10,height:10,borderRadius:"50%",background:STATUS_CLR[task.status],boxShadow:`0 0 8px ${STATUS_CLR[task.status]}88`}}/>
        </button>
        <div style={{flex:1,minWidth:0,cursor:"pointer"}} onClick={()=>onEdit(task)}>
          <div style={{fontFamily:"'Syne',sans-serif",fontWeight:600,fontSize:14,color:task.status==="Done"?"#252535":"#dde2f0",textDecoration:task.status==="Done"?"line-through":"none",lineHeight:1.35,marginBottom:5,wordBreak:"break-word"}}>
            {task.title}
          </div>
          <div style={{display:"flex",flexWrap:"wrap",gap:5,alignItems:"center"}}>
            {task.work_area&&<span style={{fontSize:10,color:aCol,background:aCol+"18",padding:"2px 7px",borderRadius:20}}>{task.work_area}</span>}
            {task.project&&<span style={{fontSize:10,color:"#a78bfa55"}}>{task.project}{task.module?` › ${task.module}`:""}</span>}
            <span style={{fontSize:11}}>{TYPE_ICON[task.task_type]}</span>
            {task.priority!=="Medium"&&<span style={{fontSize:10,color:PRIORITY_CLR[task.priority]}}>● {task.priority}</span>}
            {task.effort&&<span style={{fontSize:10,color:"#1e2030",background:"#141425",padding:"1px 6px",borderRadius:4}}>{task.effort}</span>}
            {task.recurring&&task.recurring!=="instance"&&<span style={{fontSize:10,color:"#818cf8"}}>↺</span>}
          </div>
          {task.planned_start&&(
            <div style={{marginTop:5,display:"flex",flexWrap:"wrap",gap:7,fontSize:11,color:"#334155"}}>
              <span>⏱ {task.planned_start}→{task.planned_end}{dur?` (${fmtDur(dur)})`:""}</span>
              {actDur&&<span style={{color:actDur>dur*1.2?"#f59e0b":"#64748b"}}>act {fmtDur(actDur)}</span>}
              {task.time_block_success===true&&<span style={{color:"#10b981"}}>✅</span>}
              {task.time_block_success===false&&<span style={{color:"#ef4444"}}>❌</span>}
            </div>
          )}
        </div>
        <div style={{display:"flex",gap:4,flexShrink:0}}>
          {subtasks.length>0&&<button type="button" onClick={()=>setOpen(!open)} style={{background:"#141425",border:"none",color:"#4b5563",width:26,height:26,borderRadius:6,cursor:"pointer",fontSize:11}}>{open?"▲":`${subtasks.length}▾`}</button>}
          <button type="button" onClick={onAddSub} title="Add subtask" style={{background:"#141425",border:"none",color:"#4b5563",width:26,height:26,borderRadius:6,cursor:"pointer",fontSize:15}}>+</button>
        </div>
      </div>
      {task.notes&&<div style={{padding:"0 12px 10px 32px",fontSize:11,color:"#1e2a38",fontStyle:"italic",lineHeight:1.5}}>{task.notes}</div>}
      {open&&subtasks.map(s=>(
        <div key={s.id} onClick={()=>onEdit(s)} style={{borderTop:"1px solid #0d0d18",padding:"8px 12px 8px 32px",display:"flex",gap:8,alignItems:"center",cursor:"pointer"}}>
          <div style={{width:7,height:7,borderRadius:"50%",background:STATUS_CLR[s.status],flexShrink:0}}/>
          <span style={{flex:1,fontSize:12,color:s.status==="Done"?"#1e1e2e":"#64748b",textDecoration:s.status==="Done"?"line-through":"none"}}>{s.title}</span>
          {s.work_area&&<span style={{fontSize:10,color:AREA_CLR[s.work_area]||"#94a3b8"}}>{s.work_area}</span>}
        </div>
      ))}
    </div>
  );
}

// ── Timeline ──────────────────────────────────────────────────────────────────
function TimelineView({tasks,onEdit}){
  const hours=Array.from({length:17},(_,i)=>i+7);
  return(
    <div style={{display:"flex",gap:0,width:"100%"}}>
      <div style={{width:36,flexShrink:0}}>
        <div style={{height:20}}/>
        {hours.map(h=><div key={h} style={{height:60,borderTop:"1px solid #0d0d18",paddingTop:2,color:"#1a1a2a",fontSize:10}}>{pad(h)}</div>)}
      </div>
      <div style={{flex:1,position:"relative",paddingLeft:6,minHeight:1020}}>
        <div style={{height:20,fontSize:10,color:"#1e1e2e"}}>time blocks</div>
        {hours.map(h=><div key={h} style={{height:60,borderTop:"1px solid #0d0d18"}}/>)}
        {tasks.map(task=>{
          const s=toMin(task.planned_start),e=toMin(task.planned_end)||s+30;
          const top=((s-7*60)/60)*60+20,height=Math.max(((e-s)/60)*60,18);
          const col=AREA_CLR[task.work_area]||"#a78bfa";
          return(
            <div key={task.id} onClick={()=>onEdit(task)} style={{position:"absolute",left:0,right:4,top,height,background:`${col}18`,border:`1px solid ${col}55`,borderRadius:8,padding:"3px 8px",cursor:"pointer",overflow:"hidden"}}>
              <div style={{fontSize:11,color:"#dde2f0",fontWeight:600,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{task.title}</div>
              {height>32&&<div style={{fontSize:10,color:"#334155"}}>{task.planned_start}→{task.planned_end} · {task.work_area}</div>}
            </div>
          );
        })}
        {tasks.length===0&&<div style={{position:"absolute",top:80,left:8,color:"#1a1a2a",fontSize:13}}>No time blocks for today.</div>}
      </div>
    </div>
  );
}

// ── Analytics ─────────────────────────────────────────────────────────────────
function AnalyticsView({analytics,projStats}){
  if(!analytics.length) return <div style={{textAlign:"center",padding:40,color:"#1e1e2e"}}>Loading…</div>;
  const DAY=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
  const totDone=analytics.reduce((s,d)=>s+d.done,0);
  const totTotal=analytics.reduce((s,d)=>s+d.total,0);
  const totP=analytics.reduce((s,d)=>s+d.planned_mins,0);
  const totA=analytics.reduce((s,d)=>s+d.actual_mins,0);
  return(
    <div style={{display:"grid",gap:12}}>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
        {[{l:"Completed",v:`${totDone}/${totTotal}`,c:"#10b981"},{l:"Rate",v:totTotal?`${Math.round(totDone/totTotal*100)}%`:"—",c:"#a78bfa"},{l:"Planned",v:totP?fmtDur(totP):"—",c:"#3b82f6"},{l:"Actual",v:totA?fmtDur(totA):"—",c:totA>totP?"#f59e0b":"#10b981"}].map(k=>(
          <div key={k.l} style={{background:"#0d0d18",border:"1px solid #161626",borderRadius:10,padding:"12px 14px"}}>
            <div style={{fontSize:10,color:"#334155",marginBottom:3}}>{k.l}</div>
            <div style={{fontFamily:"'Syne',sans-serif",fontWeight:700,fontSize:22,color:k.c}}>{k.v}</div>
          </div>
        ))}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:12}}>
        <div style={{background:"#0d0d18",border:"1px solid #161626",borderRadius:10,padding:14}}>
          <div style={{fontSize:11,color:"#334155",marginBottom:12,fontFamily:"'Syne',sans-serif",fontWeight:700}}>COMPLETION</div>
          <div style={{display:"flex",gap:5,alignItems:"flex-end",height:80}}>
            {analytics.map((d,i)=>{const p=d.total>0?d.done/d.total:0;return(
              <div key={i} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:3}}>
                <div style={{width:"100%",background:"#141425",borderRadius:3,height:64,display:"flex",flexDirection:"column-reverse"}}>
                  <div style={{height:`${p*100}%`,background:p>=1?"#10b981":p>=.5?"#a78bfa":"#f59e0b",borderRadius:3,minHeight:d.done>0?3:0}}/>
                </div>
                <span style={{fontSize:8,color:"#252535"}}>{DAY[i]}</span>
              </div>
            );})}
          </div>
        </div>
        <div style={{background:"#0d0d18",border:"1px solid #161626",borderRadius:10,padding:14}}>
          <div style={{fontSize:11,color:"#334155",marginBottom:12,fontFamily:"'Syne',sans-serif",fontWeight:700}}>PLAN vs ACTUAL</div>
          <div style={{display:"flex",gap:5,alignItems:"flex-end",height:80}}>
            {analytics.map((d,i)=>{
              const mx=Math.max(...analytics.map(a=>Math.max(a.planned_mins,a.actual_mins,1)));
              return(
                <div key={i} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:3}}>
                  <div style={{width:"100%",background:"#141425",borderRadius:3,height:64,display:"flex",alignItems:"flex-end",gap:1,padding:"0 1px"}}>
                    <div style={{flex:1,height:Math.max((d.planned_mins/mx)*64,1),background:"#818cf8",borderRadius:"2px 2px 0 0"}}/>
                    <div style={{flex:1,height:Math.max((d.actual_mins/mx)*64,1),background:d.actual_mins>d.planned_mins?"#f59e0b":"#10b981",borderRadius:"2px 2px 0 0"}}/>
                  </div>
                  <span style={{fontSize:8,color:"#252535"}}>{DAY[i]}</span>
                </div>
              );})}
          </div>
          <div style={{display:"flex",gap:8,marginTop:6,fontSize:9,color:"#252535"}}>
            <span><span style={{color:"#818cf8"}}>■</span> Planned</span>
            <span><span style={{color:"#10b981"}}>■</span> Under</span>
            <span><span style={{color:"#f59e0b"}}>■</span> Over</span>
          </div>
        </div>
      </div>
      <div style={{background:"#0d0d18",border:"1px solid #161626",borderRadius:10,padding:14}}>
        <div style={{fontSize:11,color:"#334155",marginBottom:10,fontFamily:"'Syne',sans-serif",fontWeight:700}}>TIME BLOCK SUCCESS</div>
        {analytics.map((d,i)=>{const p=d.tb_planned>0?d.tb_success/d.tb_planned:null;return(
          <div key={i} style={{display:"flex",alignItems:"center",gap:8,marginBottom:7}}>
            <span style={{width:24,fontSize:10,color:"#334155",flexShrink:0}}>{DAY[i]}</span>
            <div style={{flex:1,height:6,background:"#141425",borderRadius:3,overflow:"hidden"}}>
              {p!==null&&<div style={{height:"100%",width:`${p*100}%`,background:p>=.8?"#10b981":p>=.5?"#f59e0b":"#ef4444",borderRadius:3}}/>}
            </div>
            <span style={{fontSize:10,color:"#252535",width:32,textAlign:"right",flexShrink:0}}>{p!==null?`${d.tb_success}/${d.tb_planned}`:"—"}</span>
          </div>
        );})}
      </div>
      {Object.keys(projStats).filter(p=>p!=="—").length>0&&(
        <div style={{background:"#0d0d18",border:"1px solid #161626",borderRadius:10,padding:14}}>
          <div style={{fontSize:11,color:"#334155",marginBottom:10,fontFamily:"'Syne',sans-serif",fontWeight:700}}>PROJECTS</div>
          {Object.entries(projStats).filter(([p])=>p!=="—").map(([p,s])=>(
            <div key={p} style={{marginBottom:10}}>
              <div style={{display:"flex",justifyContent:"space-between",fontSize:12,marginBottom:3}}>
                <span style={{color:"#a78bfa"}}>{p}</span>
                <span style={{color:"#334155"}}>{s.done}/{s.total}{s.blocked>0?` · ${s.blocked}🚫`:""}</span>
              </div>
              <div style={{height:5,background:"#141425",borderRadius:3,overflow:"hidden"}}>
                <div style={{height:"100%",width:`${s.total?s.done/s.total*100:0}%`,background:"#a78bfa",borderRadius:3}}/>
              </div>
            </div>
          ))}
        </div>
      )}
      <div style={{background:"#0d0d18",border:"1px solid #161626",borderRadius:10,padding:14}}>
        <div style={{fontSize:11,color:"#334155",marginBottom:10,fontFamily:"'Syne',sans-serif",fontWeight:700}}>WORK AREA THIS WEEK</div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          {(()=>{
            const tot={};
            analytics.forEach(d=>Object.entries(d.by_area||{}).forEach(([a,n])=>tot[a]=(tot[a]||0)+n));
            const sum=Object.values(tot).reduce((s,n)=>s+n,0)||1;
            return Object.entries(tot).map(([a,n])=>(
              <div key={a} style={{background:(AREA_CLR[a]||"#94a3b8")+"18",border:`1px solid ${(AREA_CLR[a]||"#94a3b8")}33`,borderRadius:10,padding:"10px 12px",minWidth:70}}>
                <div style={{fontSize:20,fontFamily:"'Syne',sans-serif",fontWeight:700,color:AREA_CLR[a]||"#94a3b8"}}>{n}</div>
                <div style={{fontSize:10,color:"#334155",marginTop:1}}>{a}</div>
                <div style={{fontSize:9,color:(AREA_CLR[a]||"#94a3b8")+"66"}}>{Math.round(n/sum*100)}%</div>
              </div>
            ));
          })()}
        </div>
      </div>
    </div>
  );
}

// ── Weekly Review ─────────────────────────────────────────────────────────────
function WeeklyReview({weekDays,tasks,review,setReview,onSave,saved,onEdit,onNew}){
  const dayTasks=d=>tasks.filter(t=>t.date===d&&!t.parent_id);
  return(
    <div style={{display:"grid",gap:12}}>
      <div style={{display:"flex",gap:7,overflowX:"auto",paddingBottom:4,marginLeft:-12,marginRight:-12,paddingLeft:12,paddingRight:12}}>
        {weekDays.map(d=>{
          const dt=dayTasks(d),done=dt.filter(t=>t.status==="Done").length,isToday=d===todayStr();
          return(
            <div key={d} style={{background:"#0d0d18",border:`1px solid ${isToday?"#a78bfa44":"#161626"}`,borderRadius:10,padding:"10px",minWidth:115,flexShrink:0}}>
              <div style={{fontFamily:"'Syne',sans-serif",fontWeight:700,fontSize:11,color:isToday?"#a78bfa":"#334155"}}>{fmtShort(d)}</div>
              <div style={{fontSize:10,color:"#252535",marginBottom:6}}>{done}/{dt.length} done</div>
              {dt.slice(0,4).map(t=>(
                <div key={t.id} onClick={()=>onEdit(t)} style={{fontSize:10,color:t.status==="Done"?"#1e1e2e":"#4b5563",textDecoration:t.status==="Done"?"line-through":"none",marginBottom:3,cursor:"pointer",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                  <span style={{color:STATUS_CLR[t.status]}}>■ </span>{t.title}
                </div>
              ))}
              {dt.length>4&&<div style={{fontSize:9,color:"#1a1a2a"}}>+{dt.length-4}</div>}
              <button type="button" onClick={()=>onNew({date:d})} style={{marginTop:5,background:"transparent",border:"1px dashed #161626",color:"#1a1a2a",width:"100%",padding:"3px 0",borderRadius:5,cursor:"pointer",fontSize:9}}>+</button>
            </div>
          );
        })}
      </div>
      <div style={{background:"#0d0d18",border:"1px solid #161626",borderRadius:12,padding:16}}>
        <div style={{fontFamily:"'Syne',sans-serif",fontWeight:700,fontSize:14,marginBottom:14}}>Weekly Reflection</div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12,marginBottom:14}}>
          {[{k:"wins",l:"🏆 Wins",p:"What went well?"},{k:"blockers",l:"🚧 Blockers",p:"What slowed you?"},{k:"learnings",l:"💡 Learnings",p:"What did you learn?"}].map(f=>(
            <div key={f.k}>
              <label style={lbl}>{f.l}</label>
              <textarea value={review[f.k]} onChange={e=>setReview({...review,[f.k]:e.target.value})} placeholder={f.p} rows={4} style={{...inp,resize:"vertical",lineHeight:1.6}}/>
            </div>
          ))}
        </div>
        <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
          <label style={{...lbl,margin:0}}>Week rating</label>
          <div style={{display:"flex",gap:5}}>
            {[1,2,3,4,5].map(n=>(
              <button key={n} type="button" onClick={()=>setReview({...review,rating:n})}
                style={{background:review.rating>=n?"#a78bfa22":"transparent",border:`1px solid ${review.rating>=n?"#a78bfa":"#161626"}`,color:review.rating>=n?"#a78bfa":"#1e1e2e",width:34,height:34,borderRadius:8,cursor:"pointer",fontSize:16}}>★</button>
            ))}
          </div>
          <button type="button" onClick={onSave} style={{marginLeft:"auto",background:"#a78bfa",color:"#070710",border:"none",padding:"10px 22px",borderRadius:8,cursor:"pointer",fontWeight:700,fontSize:13,fontFamily:"'Syne',sans-serif"}}>
            {saved?"✓ Saved":"Save Review"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── All Tasks ─────────────────────────────────────────────────────────────────
function AllTasks({tasks,filter,setFilter,projects,onApply,onEdit}){
  return(
    <>
      <div style={{display:"flex",gap:8,marginBottom:14,flexWrap:"wrap"}}>
        <input placeholder="Search…" value={filter.search} onChange={e=>setFilter({...filter,search:e.target.value})}
          style={{...inp,flex:"1 1 140px"}} onKeyDown={e=>e.key==="Enter"&&onApply()}/>
        <select value={filter.project} onChange={e=>setFilter({...filter,project:e.target.value})} style={{...inp,flex:"1 1 110px"}}>
          <option value="">All Projects</option>
          {projects.map(p=><option key={p} value={p}>{p}</option>)}
        </select>
        <select value={filter.status} onChange={e=>setFilter({...filter,status:e.target.value})} style={{...inp,flex:"1 1 100px"}}>
          <option value="">All Status</option>
          {STATUSES.map(s=><option key={s} value={s}>{s}</option>)}
        </select>
        <button type="button" onClick={onApply} style={{background:"#a78bfa",border:"none",color:"#070710",padding:"10px 18px",borderRadius:8,cursor:"pointer",fontWeight:700,fontSize:13,fontFamily:"'Syne',sans-serif",flexShrink:0}}>Go</button>
      </div>
      <div style={{fontSize:10,color:"#252535",marginBottom:8}}>{tasks.length} tasks</div>
      {tasks.map(t=>(
        <div key={t.id} onClick={()=>onEdit(t)} style={{background:"#0d0d18",border:"1px solid #161626",borderRadius:10,padding:"11px 12px",marginBottom:6,cursor:"pointer",display:"flex",gap:10,alignItems:"flex-start"}}>
          <div style={{width:8,height:8,borderRadius:"50%",background:STATUS_CLR[t.status],marginTop:4,flexShrink:0}}/>
          <div style={{flex:1,minWidth:0}}>
            <div style={{fontSize:13,color:t.status==="Done"?"#252535":"#dde2f0",textDecoration:t.status==="Done"?"line-through":"none",fontFamily:"'Syne',sans-serif",fontWeight:600,marginBottom:4,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
              {t.parent_id&&"└ "}{t.title}
            </div>
            <div style={{display:"flex",flexWrap:"wrap",gap:5,fontSize:10}}>
              {t.project&&<span style={{color:"#a78bfa55"}}>{t.project}</span>}
              {t.work_area&&<span style={{color:AREA_CLR[t.work_area]||"#94a3b8",background:(AREA_CLR[t.work_area]||"#94a3b8")+"18",padding:"1px 6px",borderRadius:10}}>{t.work_area}</span>}
              <span style={{color:PRIORITY_CLR[t.priority]}}>● {t.priority}</span>
              <span style={{color:"#1e1e2e"}}>{t.date}</span>
            </div>
          </div>
          <span style={{color:"#1a1a2a",flexShrink:0,fontSize:14,marginTop:2}}>›</span>
        </div>
      ))}
    </>
  );
}

// ── APP ───────────────────────────────────────────────────────────────────────
export default function App(){
  const[tasks,setTasks]=useState([]);
  const[projects,setProjects]=useState([]);
  const[view,setView]=useState("Today");
  const[selDate,setSelDate]=useState(todayStr());
  const[weekStart,setWeekStart]=useState(mondayOf(todayStr()));
  const[modal,setModal]=useState(null);
  const[form,setForm]=useState(blankTask());
  const[filter,setFilter]=useState({project:"",status:"",search:""});
  const[loading,setLoading]=useState(false);
  const[apiOk,setApiOk]=useState(null);
  const[weekReview,setWeekReview]=useState({wins:"",blockers:"",learnings:"",rating:null});
  const[reviewSaved,setRevSaved]=useState(false);
  const[analytics,setAnalytics]=useState([]);
  const[projStats,setProjStats]=useState({});

  const loadTasks=useCallback(async(p={})=>{
    setLoading(true);
    try{const d=await apiFetch(`/tasks?${new URLSearchParams(p)}`);setTasks(d);}catch{}
    setLoading(false);
  },[]);
  const loadProjects=useCallback(async()=>{try{setProjects(await apiFetch("/projects"));}catch{}},[]);

  useEffect(()=>{apiFetch("/health").then(()=>setApiOk(true)).catch(()=>setApiOk(false));},[]);

  useEffect(()=>{
    if(view==="Today"||view==="Timeline") loadTasks({date:selDate});
    else if(view==="All Tasks") loadTasks(Object.fromEntries(Object.entries(filter).filter(([,v])=>v)));
    else if(view==="Weekly Review"){loadWeekTasks();loadReview();}
    else if(view==="Analytics") loadAnalytics();
    loadProjects();
  },[view,selDate,weekStart]);

  const loadWeekTasks=async()=>{
    const rs=await Promise.all(Array.from({length:7},(_,i)=>apiFetch(`/tasks?date=${addDays(weekStart,i)}`).catch(()=>[])));
    setTasks(rs.flat());
  };
  const loadAnalytics=async()=>{
    try{
      const[w,p]=await Promise.all([apiFetch(`/analytics/week?start=${weekStart}`),apiFetch("/analytics/projects")]);
      setAnalytics(w);setProjStats(p);
    }catch{}
  };
  const loadReview=async()=>{
    try{const d=await apiFetch(`/reviews/${weekStart}`);setWeekReview({wins:d.wins||"",blockers:d.blockers||"",learnings:d.learnings||"",rating:d.rating||null});}catch{}
  };

  const saveTask=async()=>{
    if(!form.title.trim()) return;
    const payload={...form,work_area:WORK_AREA_FULL[form.work_area]||form.work_area};
    try{
      if(modal?.mode==="edit") await apiFetch(`/tasks/${modal.task.id}`,{method:"PATCH",body:JSON.stringify(payload)});
      else await apiFetch("/tasks",{method:"POST",body:JSON.stringify(payload)});
      setModal(null);
      if(view==="Today"||view==="Timeline") loadTasks({date:selDate});
      else if(view==="All Tasks") loadTasks(Object.fromEntries(Object.entries(filter).filter(([,v])=>v)));
      else if(view==="Weekly Review") loadWeekTasks();
      loadProjects();
    }catch{}
  };

  const deleteTask=async id=>{
    await apiFetch(`/tasks/${id}`,{method:"DELETE"});
    setModal(null);
    loadTasks(view==="Today"||view==="Timeline"?{date:selDate}:Object.fromEntries(Object.entries(filter).filter(([,v])=>v)));
  };

  const patchStatus=async(id,status)=>{
    await apiFetch(`/tasks/${id}`,{method:"PATCH",body:JSON.stringify({status})});
    setTasks(ts=>ts.map(t=>t.id===id?{...t,status}:t));
  };

  const saveReview=async()=>{
    await apiFetch(`/reviews/${weekStart}`,{method:"PUT",body:JSON.stringify({week_start:weekStart,...weekReview})});
    setRevSaved(true);setTimeout(()=>setRevSaved(false),2000);
  };

  const openEdit=task=>{
    const shortArea=Object.entries(WORK_AREA_FULL).find(([,v])=>v===task.work_area)?.[0]||task.work_area;
    setForm({...task,work_area:shortArea});
    setModal({mode:"edit",task});
  };
  const openNew=(o={})=>{setForm(blankTask({date:selDate,...o}));setModal({mode:"new"});};

  const todayList=tasks.filter(t=>t.date===selDate&&!t.parent_id);
  const todayDone=todayList.filter(t=>t.status==="Done").length;
  const weekDays=Array.from({length:7},(_,i)=>addDays(weekStart,i));
  const timelineTasks=tasks.filter(t=>t.date===selDate&&t.planned_start).sort((a,b)=>toMin(a.planned_start)-toMin(b.planned_start));

  return(
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Syne:wght@600;700;800&display=swap');
        html,body,#root{margin:0;padding:0;width:100%;background:#070710;overflow-x:hidden;}
        *{box-sizing:border-box;margin:0;padding:0;}
        input[type=date],input[type=time]{color-scheme:dark;}
        select option{background:#111120;}
        ::-webkit-scrollbar{width:4px;height:4px;}
        ::-webkit-scrollbar-track{background:transparent;}
        ::-webkit-scrollbar-thumb{background:#1e1e30;border-radius:2px;}
        .mob-only{display:flex!important;}
        .desk-only{display:none!important;}
        @media(min-width:640px){.mob-only{display:none!important;}.desk-only{display:flex!important;}
          .main-pad{padding:16px 20px 28px!important;}
        }
      `}</style>

      <div style={{fontFamily:"'DM Mono','Courier New',monospace",background:"#070710",minHeight:"100dvh",color:"#e2e8f0",display:"flex",flexDirection:"column",width:"100%",overflowX:"hidden"}}>

        {/* HEADER */}
        <header style={{borderBottom:"1px solid #0d0d18",padding:"0 12px",display:"flex",alignItems:"center",gap:8,height:46,position:"sticky",top:0,background:"#070710ee",backdropFilter:"blur(14px)",zIndex:100,width:"100%",flexShrink:0}}>
          <div style={{fontFamily:"'Syne',sans-serif",fontWeight:800,fontSize:16,color:"#a78bfa",letterSpacing:-1,flexShrink:0}}>◈ TF</div>

          <nav className="desk-only" style={{gap:2,marginLeft:6}}>
            {VIEWS.map(v=>(
              <button key={v} type="button" onClick={()=>setView(v)}
                style={{background:view===v?"#13132a":"transparent",border:view===v?"1px solid #a78bfa33":"1px solid transparent",color:view===v?"#a78bfa":"#334155",padding:"4px 12px",borderRadius:6,cursor:"pointer",fontSize:12,fontFamily:"'DM Mono',monospace",transition:"all .12s",whiteSpace:"nowrap"}}>
                {v}
              </button>
            ))}
          </nav>

          <span className="mob-only" style={{fontSize:12,color:"#4b5563",fontFamily:"'Syne',sans-serif",fontWeight:700,flex:1,marginLeft:4}}>
            {VIEW_ICON[view]} {view}
          </span>

          <div style={{marginLeft:"auto",display:"flex",gap:6,alignItems:"center"}}>
            {apiOk===false&&<span style={{fontSize:9,color:"#ef4444",background:"#ef444418",padding:"2px 5px",borderRadius:4}}>offline</span>}
            {apiOk===true&&<span style={{fontSize:9,color:"#10b98144"}}>● live</span>}
            {view==="Today"&&<span style={{fontSize:11,color:"#252535"}}>{todayDone}/{todayList.length}</span>}
            <button type="button" onClick={()=>openNew()}
              style={{background:"#a78bfa",color:"#070710",border:"none",width:30,height:30,borderRadius:8,cursor:"pointer",fontWeight:900,fontSize:18,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,lineHeight:1}}>+</button>
          </div>
        </header>

        {/* MAIN */}
        <main className="main-pad" style={{flex:1,padding:"12px 12px 80px",width:"100%",minWidth:0,overflowX:"hidden"}}>

          {/* Date nav */}
          {(view==="Today"||view==="Timeline")&&(
            <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:12,flexWrap:"wrap"}}>
              <div style={{display:"flex",gap:4,alignItems:"center"}}>
                <button type="button" onClick={()=>setSelDate(addDays(selDate,-1))} style={{background:"#0d0d18",border:"1px solid #161626",color:"#4b5563",width:28,height:28,borderRadius:7,cursor:"pointer",fontSize:14,flexShrink:0}}>‹</button>
                <input type="date" value={selDate} onChange={e=>setSelDate(e.target.value)} style={{...inp,width:"auto",padding:"5px 8px",fontSize:12}}/>
                <button type="button" onClick={()=>setSelDate(addDays(selDate,1))} style={{background:"#0d0d18",border:"1px solid #161626",color:"#4b5563",width:28,height:28,borderRadius:7,cursor:"pointer",fontSize:14,flexShrink:0}}>›</button>
                {selDate!==todayStr()&&<button type="button" onClick={()=>setSelDate(todayStr())} style={{background:"#0d0d18",border:"1px solid #161626",color:"#4b5563",padding:"4px 10px",borderRadius:7,cursor:"pointer",fontSize:10,fontFamily:"'DM Mono',monospace",flexShrink:0}}>Today</button>}
              </div>
              <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                {STATUSES.map(s=>(
                  <span key={s} style={{fontSize:9,color:STATUS_CLR[s],background:STATUS_CLR[s]+"14",padding:"2px 6px",borderRadius:10,whiteSpace:"nowrap"}}>
                    {todayList.filter(t=>t.status===s).length} {s}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Week nav */}
          {(view==="Analytics"||view==="Weekly Review")&&(
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:14}}>
              <button type="button" onClick={()=>setWeekStart(addDays(weekStart,-7))} style={{background:"#0d0d18",border:"1px solid #161626",color:"#4b5563",padding:"5px 10px",borderRadius:7,cursor:"pointer",fontSize:12,fontFamily:"'DM Mono',monospace"}}>‹</button>
              <span style={{fontSize:11,color:"#334155",flex:1,textAlign:"center"}}>{fmtDate(weekStart)} — {fmtDate(addDays(weekStart,6))}</span>
              <button type="button" onClick={()=>setWeekStart(addDays(weekStart,7))} style={{background:"#0d0d18",border:"1px solid #161626",color:"#4b5563",padding:"5px 10px",borderRadius:7,cursor:"pointer",fontSize:12,fontFamily:"'DM Mono',monospace"}}>›</button>
            </div>
          )}

          {view==="Today"&&(
            <>
              {loading&&<div style={{textAlign:"center",padding:40,color:"#1a1a2a",fontSize:13}}>Loading…</div>}
              {!loading&&todayList.length===0&&(
                <div style={{textAlign:"center",padding:"60px 0",color:"#1a1a2a"}}>
                  <div style={{fontSize:36,marginBottom:10,opacity:.3}}>◻</div>
                  <div style={{fontFamily:"'Syne',sans-serif",fontSize:13,color:"#252535",marginBottom:14}}>No tasks for {fmtDate(selDate)}</div>
                  <button type="button" onClick={()=>openNew()} style={{background:"transparent",border:"1px solid #a78bfa33",color:"#a78bfa",padding:"8px 20px",borderRadius:8,cursor:"pointer",fontSize:12}}>Add first task</button>
                </div>
              )}
              {todayList.map(t=>(
                <TaskCard key={t.id} task={t} subtasks={tasks.filter(s=>s.parent_id===t.id)}
                  onEdit={openEdit} onStatusChange={patchStatus}
                  onAddSub={()=>openNew({parent_id:t.id,project:t.project,date:t.date})}/>
              ))}
            </>
          )}
          {view==="All Tasks"&&<AllTasks tasks={tasks} filter={filter} setFilter={setFilter} projects={projects} onApply={()=>loadTasks(Object.fromEntries(Object.entries(filter).filter(([,v])=>v)))} onEdit={openEdit}/>}
          {view==="Timeline"&&<TimelineView tasks={timelineTasks} onEdit={openEdit}/>}
          {view==="Analytics"&&<AnalyticsView analytics={analytics} projStats={projStats}/>}
          {view==="Weekly Review"&&<WeeklyReview weekDays={weekDays} tasks={tasks} review={weekReview} setReview={setWeekReview} onSave={saveReview} saved={reviewSaved} onEdit={openEdit} onNew={openNew}/>}
        </main>

        {/* MOBILE BOTTOM NAV */}
        <nav className="mob-only" style={{position:"fixed",bottom:0,left:0,right:0,background:"#0a0a12",borderTop:"1px solid #0d0d18",justifyContent:"space-around",padding:"6px 0 max(10px,env(safe-area-inset-bottom))",zIndex:100,width:"100%"}}>
          {VIEWS.map(v=>(
            <button key={v} type="button" onClick={()=>setView(v)}
              style={{background:"transparent",border:"none",color:view===v?"#a78bfa":"#252535",cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",gap:2,padding:"2px 0",fontFamily:"'DM Mono',monospace",flex:1,minWidth:0}}>
              <span style={{fontSize:15,lineHeight:1}}>{VIEW_ICON[v]}</span>
              <span style={{fontSize:8,whiteSpace:"nowrap"}}>{v==="Weekly Review"?"Review":v==="All Tasks"?"Tasks":v}</span>
            </button>
          ))}
        </nav>
      </div>

      {modal&&(
        <TaskModal form={form} setForm={setForm} mode={modal.mode}
          onSave={saveTask}
          onDelete={modal.mode==="edit"?()=>deleteTask(modal.task.id):null}
          onClose={()=>setModal(null)}
          projects={projects}/>
      )}
    </>
  );
}