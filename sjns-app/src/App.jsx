import { useState, useEffect, useRef } from "react";
import {
  LayoutDashboard, Users, CheckSquare, UserCog, Upload, Plus, X, Search,
  FileText, Trash2, ChevronDown, LogOut, AlertTriangle, Download, FileUp,
  Pencil, Filter, Play, Square, Timer, Clock, KeyRound,
} from "lucide-react";
import { supabase } from "./supabaseClient";

/* ---------------------------------- data ---------------------------------- */

const ENTITY_TYPES = ["Sole Trader", "Partnership", "Company", "Trust", "SMSF"];
const TASK_TYPES = ["Annual", "Monthly/Periodic", "Adhoc"];
const STATUSES = ["Not Started", "In Progress", "Review", "Completed"];

const STATUS_STYLE = {
  "Not Started": { bg: "#EFEEE9", fg: "#6B6B63", dot: "#8B8B85" },
  "In Progress": { bg: "#E7F0F5", fg: "#2C5570", dot: "#3B6E8F" },
  "Review": { bg: "#FBF1DC", fg: "#8A6A16", dot: "#B8912B" },
  "Completed": { bg: "#E4EDE9", fg: "#14453D", dot: "#14453D" },
};
const TYPE_STYLE = { "Annual": "#14453D", "Monthly/Periodic": "#3B6E8F", "Adhoc": "#8B8B85" };

function todayISO() { return new Date().toISOString().slice(0, 10); }
function fmtDate(iso) {
  if (!iso) return "—";
  return new Date(iso + "T00:00:00").toLocaleDateString("en-AU", { day: "2-digit", month: "short", year: "numeric" });
}
function fmtTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit" });
}
function fmtDuration(ms) {
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  return `${Math.floor(totalMin / 60)}h ${String(totalMin % 60).padStart(2, "0")}m`;
}
function isOverdue(t) { return t.status !== "Completed" && t.due_date && t.due_date < todayISO(); }
function isDueSoon(t) {
  if (t.status === "Completed" || !t.due_date) return false;
  const days = (new Date(t.due_date) - new Date(todayISO())) / 86400000;
  return days >= 0 && days <= 5;
}

/* ------------------------------- UI atoms ------------------------------- */

function StatusBadge({ status }) {
  const s = STATUS_STYLE[status] || STATUS_STYLE["Not Started"];
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium"
      style={{ backgroundColor: s.bg, color: s.fg, fontFamily: "'IBM Plex Mono', monospace", letterSpacing: "0.02em" }}>
      <span style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: s.dot, display: "inline-block" }} />
      {status.toUpperCase()}
    </span>
  );
}
function TypeTag({ type }) {
  const c = TYPE_STYLE[type] || "#6B6B63";
  return (
    <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-medium border"
      style={{ borderColor: c, color: c, fontFamily: "'IBM Plex Mono', monospace" }}>
      {type}
    </span>
  );
}
function Modal({ title, onClose, children, wide }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: "rgba(28,35,33,0.45)" }}>
      <div className={`w-full ${wide ? "max-w-2xl" : "max-w-md"} max-h-[85vh] overflow-y-auto`}
        style={{ backgroundColor: "#FFFFFF", border: "1px solid #E4E2DC", borderRadius: 12 }}>
        <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: "1px solid #E4E2DC" }}>
          <h3 style={{ fontFamily: "Arial, sans-serif", fontSize: 19, fontWeight: 600, color: "#1C2321" }}>{title}</h3>
          <button onClick={onClose} className="p-1 rounded hover:opacity-60" aria-label="Close"><X size={18} color="#6B6B63" /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}
function Field({ label, children }) {
  return (
    <label className="block mb-4">
      <span className="block text-xs font-medium mb-1.5" style={{ color: "#6B6B63", letterSpacing: "0.03em", textTransform: "uppercase" }}>{label}</span>
      {children}
    </label>
  );
}
const inputStyle = {
  width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #E4E2DC",
  fontSize: 14, color: "#1C2321", fontFamily: "Inter, sans-serif", outline: "none", backgroundColor: "#FAFAF8",
};
function Btn({ children, onClick, variant = "primary", size = "md", icon: Icon, type = "button", style, disabled }) {
  const base = { display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 6, fontWeight: 600, fontSize: size === "sm" ? 13 : 14, padding: size === "sm" ? "6px 12px" : "9px 16px", cursor: disabled ? "not-allowed" : "pointer", border: "1px solid transparent", fontFamily: "Inter, sans-serif", opacity: disabled ? 0.6 : 1 };
  const variants = {
    primary: { backgroundColor: "#14453D", color: "#FFFFFF" },
    secondary: { backgroundColor: "#FFFFFF", color: "#14453D", border: "1px solid #14453D" },
    ghost: { backgroundColor: "transparent", color: "#6B6B63", border: "1px solid #E4E2DC" },
    danger: { backgroundColor: "#FFFFFF", color: "#A8402F", border: "1px solid #A8402F" },
  };
  return (
    <button type={type} onClick={onClick} disabled={disabled} style={{ ...base, ...variants[variant], ...style }}>
      {Icon && <Icon size={size === "sm" ? 14 : 16} />}
      {children}
    </button>
  );
}
function StatCard({ label, value, tone }) {
  return (
    <div className="rounded-lg p-4" style={{ backgroundColor: "#FFFFFF", border: "1px solid #E4E2DC" }}>
      <div className="text-xs font-medium mb-1.5" style={{ color: "#6B6B63", textTransform: "uppercase", letterSpacing: "0.04em" }}>{label}</div>
      <div style={{ fontFamily: "Arial, sans-serif", fontSize: 30, fontWeight: 600, color: tone || "#1C2321" }}>{value}</div>
    </div>
  );
}

/* -------------------------------- CSV import ------------------------------- */

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((c) => c.trim());
    return {
      name: cells[0] || "",
      email: cells[1] || "",
      phone: cells[2] || "",
      entity_type: ENTITY_TYPES.includes(cells[3]) ? cells[3] : ENTITY_TYPES[0],
    };
  }).filter((r) => r.name);
}
function downloadCsvTemplate() {
  const csv = "Client Name,Email,Phone,Entity Type\nExample Pty Ltd,accounts@example.com.au,0400 000 000,Company\n";
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = "client_import_template.csv"; a.click();
  URL.revokeObjectURL(url);
}

/* --------------------------------- App root -------------------------------- */

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = loading, null = signed out
  const [profile, setProfile] = useState(null);
  const [staff, setStaff] = useState([]);
  const [clients, setClients] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [timeLogs, setTimeLogs] = useState([]);
  const [tab, setTab] = useState("dashboard");
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((event, sess) => {
      if (event === "PASSWORD_RECOVERY") setRecoveryMode(true);
      setSession(sess);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setProfile(null); return; }
    (async () => {
      const { data } = await supabase.from("profiles").select("*").eq("id", session.user.id).single();
      setProfile(data);
    })();
  }, [session]);

  async function loadAll() {
    const [{ data: staffData }, { data: clientData }, { data: taskData }, { data: logData }] = await Promise.all([
      supabase.from("profiles").select("*").order("name"),
      supabase.from("clients").select("*, documents(*)").order("name"),
      supabase.from("tasks").select("*").order("due_date"),
      supabase.from("time_logs").select("*").order("clock_in", { ascending: false }),
    ]);
    if (staffData) setStaff(staffData);
    if (clientData) setClients(clientData);
    if (taskData) setTasks(taskData);
    if (logData) setTimeLogs(logData);
  }

  useEffect(() => { if (profile) loadAll(); }, [profile]);

  if (session === undefined) {
    return <div style={{ padding: 60, textAlign: "center", color: "#6B6B63", fontFamily: "Inter, sans-serif" }}>Loading…</div>;
  }
  if (recoveryMode) {
    return <SetNewPasswordScreen onDone={() => setRecoveryMode(false)} />;
  }
  if (!session || !profile) {
    return <AuthScreen />;
  }

  return (
    <div style={{ fontFamily: "Inter, sans-serif", backgroundColor: "#FAFAF8", minHeight: "100vh", color: "#1C2321" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap');
        * { box-sizing: border-box; } ::placeholder { color: #A5A49B; } select { appearance: none; }
      `}</style>
      <div className="flex" style={{ minHeight: "100vh" }}>
        {profile.role === "Admin" && <Sidebar tab={tab} setTab={setTab} />}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: "1px solid #E4E2DC", backgroundColor: "#FFFFFF" }}>
            <div>
              <div style={{ fontFamily: "Arial, sans-serif", fontSize: 20, fontWeight: 600 }}>{profile.role === "Admin" ? "Firm overview" : "My tasks"}</div>
              <div style={{ fontSize: 12.5, color: "#6B6B63" }}>{fmtDate(todayISO())}</div>
            </div>
            <div className="relative">
              <button onClick={() => setUserMenuOpen((v) => !v)} className="flex items-center gap-2 px-3 py-2 rounded-lg" style={{ border: "1px solid #E4E2DC", backgroundColor: "#FAFAF8" }}>
                <div style={{ width: 28, height: 28, borderRadius: 999, backgroundColor: "#14453D", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 600 }}>
                  {profile.name.split(" ").map((n) => n[0]).join("")}
                </div>
                <div className="text-left">
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{profile.name}</div>
                  <div style={{ fontSize: 11, color: "#6B6B63" }}>{profile.role}</div>
                </div>
                <ChevronDown size={14} color="#6B6B63" />
              </button>
              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-48 rounded-lg overflow-hidden z-10" style={{ backgroundColor: "#FFFFFF", border: "1px solid #E4E2DC", boxShadow: "0 6px 20px rgba(28,35,33,0.08)" }}>
                  <button onClick={() => { setShowChangePassword(true); setUserMenuOpen(false); }} className="w-full text-left px-3 py-2.5 flex items-center gap-2" style={{ fontSize: 13, color: "#1C2321", borderBottom: "1px solid #E4E2DC" }}>
                    <KeyRound size={14} /> Change password
                  </button>
                  <button onClick={() => supabase.auth.signOut()} className="w-full text-left px-3 py-2.5 flex items-center gap-2" style={{ fontSize: 13, color: "#A8402F" }}>
                    <LogOut size={14} /> Sign out
                  </button>
                </div>
              )}
              {showChangePassword && <ChangePasswordModal onClose={() => setShowChangePassword(false)} />}
            </div>
          </div>

          <div className="p-6">
            <ClockWidget profile={profile} timeLogs={timeLogs} onChange={loadAll} />
            {profile.role === "Admin" ? (
              <>
                {tab === "dashboard" && <AdminDashboard clients={clients} tasks={tasks} staff={staff} />}
                {tab === "clients" && <ClientsView clients={clients} onChange={loadAll} />}
                {tab === "tasks" && <TasksView tasks={tasks} clients={clients} staff={staff} isAdmin onChange={loadAll} />}
                {tab === "team" && <TeamView staff={staff} tasks={tasks} timeLogs={timeLogs} onChange={loadAll} />}
                {tab === "timesheets" && <TimesheetsView staff={staff} timeLogs={timeLogs} />}
              </>
            ) : (
              <StaffDashboard tasks={tasks.filter((t) => t.assignee_id === profile.id)} clients={clients} onChange={loadAll} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- Auth ------------------------------- */

function AuthScreen() {
  const [mode, setMode] = useState("signin"); // signin | signup | forgot
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  function switchMode(next) {
    setMode(next); setError(""); setNotice("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(""); setNotice(""); setLoading(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name } } });
        if (error) throw error;
        if (data.user && !data.session) {
          setNotice("Account created. Check your inbox for a confirmation email, click the link, then sign in below.");
          setMode("signin");
        }
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
        if (error) throw error;
        setNotice("If that email has an account, a reset link is on its way. Click it to set a new password.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: "#FAFAF8", fontFamily: "Inter, sans-serif", padding: 24 }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap');`}</style>
      <form onSubmit={handleSubmit} className="w-full max-w-sm p-8" style={{ backgroundColor: "#FFFFFF", border: "1px solid #E4E2DC", borderRadius: 16, textAlign: "center" }}>
        <div style={{ width: 60, height: 60, borderRadius: 10, backgroundColor: "#14453D", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", fontFamily: "Arial, sans-serif", fontWeight: 700, fontSize: 20 }}>SJNS</div>
        {/* <div style={{ fontFamily: "Arial, sans-serif", fontSize: 24, fontWeight: 700, color: "#1C2321" }}>S J N S</div> */}
        <div style={{ fontSize: 13, color: "#6B6B63", marginBottom: 24 }}>Task management, accounted for.</div>

        {mode === "signup" && (
          <input style={{ ...inputStyle, marginBottom: 10 }} placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} required />
        )}
        <input style={{ ...inputStyle, marginBottom: mode === "forgot" ? 14 : 10 }} type="email" placeholder="name@sjnsco.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
        {mode !== "forgot" && (
          <input style={{ ...inputStyle, marginBottom: 14 }} type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
        )}

        {notice && <div style= {{ fontSize: 12.5, color: "#14453D", backgroundColor: "#E4EDE9", padding: "8px 10px", borderRadius: 6, marginBottom: 12, textAlign: "left" }}>{notice}</div>}
        {error && <div style={{ fontSize: 12.5, color: "#A8402F", marginBottom: 12, textAlign: "left" }}>{error}</div>}

        <Btn type="submit" disabled={loading} style={{ width: "100%", justifyContent: "center" }}>
          {loading ? "Please wait…" : mode === "signup" ? "Create account" : mode === "forgot" ? "Send reset link" : "Sign in"}
        </Btn>

        {mode === "signin" && (
          <button type="button" onClick={() => switchMode("forgot")} style={{ color: "#6B6B63", fontSize: 12.5, background: "none", border: "none", cursor: "pointer", marginTop: 12 }}>
            Forgot password?
          </button>
        )}

        <div style={{ fontSize: 12.5, color: "#6B6B63", marginTop: 16 }}>
          {mode === "signin" && (
            <>New here? <button type="button" onClick={() => switchMode("signup")} style={{ color: "#14453D", fontWeight: 600, background: "none", border: "none", cursor: "pointer" }}>Create an account</button></>
          )}
          {mode === "signup" && (
            <>Already have one? <button type="button" onClick={() => switchMode("signin")} style={{ color: "#14453D", fontWeight: 600, background: "none", border: "none", cursor: "pointer" }}>Sign in</button></>
          )}
          {mode === "forgot" && (
            <>Remembered it? <button type="button" onClick={() => switchMode("signin")} style={{ color: "#14453D", fontWeight: 600, background: "none", border: "none", cursor: "pointer" }}>Back to sign in</button></>
          )}
        </div>
        <div style={{ fontSize: 11, color: "#A5A49B", marginTop: 14, lineHeight: 1.5 }}>
          New accounts default to Staff. Promote to Admin from the Supabase table editor (profiles table).
        </div>
      </form>
    </div>
  );
}

/* ---------------------------- Set new password ---------------------------- */

function SetNewPasswordScreen({ onDone }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (password !== confirm) { setError("Passwords don't match."); return; }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: "#FAFAF8", fontFamily: "Inter, sans-serif", padding: 24 }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap');`}</style>
      <form onSubmit={handleSubmit} className="w-full max-w-sm p-8" style={{ backgroundColor: "#FFFFFF", border: "1px solid #E4E2DC", borderRadius: 16, textAlign: "center" }}>
        <div style={{ fontFamily: "Arial, sans-serif", fontSize: 22, fontWeight: 700, color: "#1C2321", marginBottom: 4 }}>Set a new password</div>
        <div style={{ fontSize: 13, color: "#6B6B63", marginBottom: 20 }}>Choose a new password for your account.</div>

        <input style={{ ...inputStyle, marginBottom: 10 }} type="password" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
        <input style={{ ...inputStyle, marginBottom: 14 }} type="password" placeholder="Confirm new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={6} />

        {error && <div style={{ fontSize: 12.5, color: "#A8402F", marginBottom: 12, textAlign: "left" }}>{error}</div>}

        <Btn type="submit" disabled={loading} style={{ width: "100%", justifyContent: "center" }}>
          {loading ? "Saving…" : "Save new password"}
        </Btn>
      </form>
    </div>
  );
}

/* ---------------------------- Change password (logged in) ---------------------------- */

function ChangePasswordModal({ onClose }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSave() {
    setError("");
    if (password !== confirm) { setError("Passwords don't match."); return; }
    if (password.length < 6) { setError("Password must be at least 6 characters."); return; }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal title="Change password" onClose={onClose}>
      {done ? (
        <div style={{ fontSize: 13.5, color: "#14453D" }}>Password updated. You're all set.</div>
      ) : (
        <>
          <Field label="New password">
            <input type="password" style={inputStyle} value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} />
          </Field>
          <Field label="Confirm new password">
            <input type="password" style={inputStyle} value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength={6} />
          </Field>
          {error && <div style={{ fontSize: 12.5, color: "#A8402F", marginBottom: 12 }}>{error}</div>}
          <div className="flex justify-end gap-2 mt-2">
            <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
            <Btn onClick={handleSave} disabled={loading}>{loading ? "Saving…" : "Save password"}</Btn>
          </div>
        </>
      )}
    </Modal>
  );
}

/* -------------------------------- Sidebar ------------------------------- */

function Sidebar({ tab, setTab }) {
  const items = [
    { id: "dashboard", label: "Overview", icon: LayoutDashboard },
    { id: "clients", label: "Clients", icon: Users },
    { id: "tasks", label: "Tasks", icon: CheckSquare },
    { id: "timesheets", label: "Timesheets", icon: Timer },
    { id: "team", label: "Team", icon: UserCog },
  ];
  return (
    <div style={{ width: 200, borderRight: "1px solid #E4E2DC", backgroundColor: "#FFFFFF", flexShrink: 0 }}>
      <div className="px-5 py-4 flex items-center gap-2" style={{ borderBottom: "1px solid #E4E2DC" }}>
        <div style={{ width: 26, height: 26, borderRadius: 6, backgroundColor: "#14453D", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Arial, sans-serif", fontWeight: 700, fontSize: 13 }}>S</div>
        <span style={{ fontFamily: "Arial, sans-serif", fontWeight: 600, fontSize: 16 }}> SJNS </span>
      </div>
      <nav className="p-3">
        {items.map((it) => {
          const active = tab === it.id;
          return (
            <button key={it.id} onClick={() => setTab(it.id)} className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg mb-1"
              style={{ backgroundColor: active ? "#EAF0EC" : "transparent", color: active ? "#14453D" : "#6B6B63", fontWeight: active ? 600 : 500, fontSize: 13.5, border: "none", cursor: "pointer", textAlign: "left" }}>
              <it.icon size={17} />{it.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/* -------------------------------- Clock widget ------------------------------ */

function ClockWidget({ profile, timeLogs, onChange }) {
  const [now, setNow] = useState(Date.now());
  const activeLog = timeLogs.find((l) => l.staff_id === profile.id && !l.clock_out);

  useEffect(() => {
    if (!activeLog) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [activeLog?.id]);

  const todaysLogs = timeLogs.filter((l) => l.staff_id === profile.id && l.date === todayISO());
  const todaysTotalMs = todaysLogs.reduce((sum, l) => {
    const end = l.clock_out ? new Date(l.clock_out).getTime() : now;
    return sum + (end - new Date(l.clock_in).getTime());
  }, 0);

  async function clockIn() {
    await supabase.from("time_logs").insert({ staff_id: profile.id, date: todayISO(), clock_in: new Date().toISOString() });
    onChange();
  }
  async function clockOut() {
    await supabase.from("time_logs").update({ clock_out: new Date().toISOString() }).eq("id", activeLog.id);
    onChange();
  }

  return (
    <div className="rounded-lg mb-6 px-5 py-4 flex items-center justify-between flex-wrap gap-4" style={{ backgroundColor: "#FFFFFF", border: "1px solid #E4E2DC" }}>
      <div className="flex items-center gap-3">
        <div style={{ width: 38, height: 38, borderRadius: 999, backgroundColor: activeLog ? "#E4EDE9" : "#EFEEE9", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Clock size={18} color={activeLog ? "#14453D" : "#8B8B85"} />
        </div>
        <div>
          <div style={{ fontSize: 13.5, fontWeight: 600 }}>{activeLog ? `Clocked in since ${fmtTime(activeLog.clock_in)}` : "Not clocked in"}</div>
          <div style={{ fontSize: 12, color: "#6B6B63" }}>Today's total: <span style={{ fontFamily: "'IBM Plex Mono', monospace" }}>{fmtDuration(todaysTotalMs)}</span></div>
        </div>
      </div>
      {activeLog ? <Btn variant="danger" icon={Square} onClick={clockOut}>Clock out</Btn> : <Btn icon={Play} onClick={clockIn}>Clock in</Btn>}
    </div>
  );
}

/* ----------------------------- Admin dashboard ---------------------------- */

function AdminDashboard({ clients, tasks, staff }) {
  const open = tasks.filter((t) => t.status !== "Completed").length;
  const overdue = tasks.filter(isOverdue).length;
  const dueSoon = tasks.filter((t) => isOverdue(t) || isDueSoon(t));
  const completed = tasks.filter((t) => t.status === "Completed").length;

  return (
    <div>
      <div className="grid grid-cols-4 gap-4 mb-6">
        <StatCard label="Clients on file" value={clients.length} />
        <StatCard label="Open tasks" value={open} />
        <StatCard label="Overdue" value={overdue} tone={overdue > 0 ? "#A8402F" : "#1C2321"} />
        <StatCard label="Completed" value={completed} tone="#14453D" />
      </div>
      <div className="rounded-lg" style={{ backgroundColor: "#FFFFFF", border: "1px solid #E4E2DC" }}>
        <div className="px-5 py-3.5 flex items-center gap-2" style={{ borderBottom: "1px solid #E4E2DC" }}>
          <AlertTriangle size={15} color="#B8912B" /><span style={{ fontWeight: 600, fontSize: 14 }}>Due within 5 days</span>
        </div>
        {dueSoon.length === 0 ? (
          <div className="px-5 py-8 text-center" style={{ color: "#6B6B63", fontSize: 13.5 }}>Nothing urgent right now.</div>
        ) : dueSoon.map((t) => {
          const client = clients.find((c) => c.id === t.client_id);
          const assignee = staff.find((s) => s.id === t.assignee_id);
          return (
            <div key={t.id} className="px-5 py-3 flex items-center justify-between" style={{ borderBottom: "1px solid #F0EFEA" }}>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t.title}</div>
                <div style={{ fontSize: 12, color: "#6B6B63" }}>{client?.name} · {assignee?.name}</div>
              </div>
              <div className="flex items-center gap-3">
                <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12.5, color: isOverdue(t) ? "#A8402F" : "#6B6B63" }}>{fmtDate(t.due_date)}</span>
                <StatusBadge status={t.status} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------- Clients view ----------------------------- */

function ClientsView({ clients, onChange }) {
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [showCsv, setShowCsv] = useState(false);
  const [detail, setDetail] = useState(null);
  const filtered = clients.filter((c) => c.name.toLowerCase().includes(search.toLowerCase()));

  async function addClient(client) {
    await supabase.from("clients").insert(client);
    setShowAdd(false); onChange();
  }
  async function removeClient(id) {
    await supabase.from("clients").delete().eq("id", id);
    setDetail(null); onChange();
  }
  async function updateClient(updated) {
    const { id, documents, ...fields } = updated;
    await supabase.from("clients").update(fields).eq("id", id);
    setDetail(null); onChange();
  }
  async function importRows(rows) {
    await supabase.from("clients").insert(rows);
    setShowCsv(false); onChange();
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4 gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search size={15} color="#A5A49B" style={{ position: "absolute", left: 10, top: 10 }} />
          <input placeholder="Search clients" value={search} onChange={(e) => setSearch(e.target.value)} style={{ ...inputStyle, paddingLeft: 32 }} />
        </div>
        <div className="flex gap-2">
          <Btn variant="ghost" icon={Upload} onClick={() => setShowCsv(true)}>Import CSV</Btn>
          <Btn icon={Plus} onClick={() => setShowAdd(true)}>Add client</Btn>
        </div>
      </div>
      <div className="rounded-lg overflow-hidden" style={{ backgroundColor: "#FFFFFF", border: "1px solid #E4E2DC" }}>
        <table className="w-full" style={{ borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ backgroundColor: "#FAFAF8", borderBottom: "1px solid #E4E2DC" }}>
              {["Client", "Entity type", "Contact", "Documents", ""].map((h) => (
                <th key={h} className="text-left px-4 py-2.5" style={{ fontSize: 11.5, color: "#6B6B63", textTransform: "uppercase", letterSpacing: "0.03em", fontWeight: 600 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => (
              <tr key={c.id} style={{ borderBottom: "1px solid #F0EFEA", cursor: "pointer" }} onClick={() => setDetail(c)}>
                <td className="px-4 py-3" style={{ fontSize: 13.5, fontWeight: 600 }}>{c.name}</td>
                <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full text-[11px]" style={{ backgroundColor: "#EFEEE9", color: "#6B6B63" }}>{c.entity_type}</span></td>
                <td className="px-4 py-3" style={{ fontSize: 12.5, color: "#6B6B63" }}>{c.email}</td>
                <td className="px-4 py-3" style={{ fontSize: 12.5, color: "#6B6B63" }}>{(c.documents || []).length} file{(c.documents || []).length === 1 ? "" : "s"}</td>
                <td className="px-4 py-3 text-right"><Pencil size={14} color="#A5A49B" /></td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center" style={{ color: "#A5A49B", fontSize: 13 }}>No clients found.</td></tr>}
          </tbody>
        </table>
      </div>
      {showAdd && <ClientFormModal onClose={() => setShowAdd(false)} onSave={addClient} />}
      {showCsv && <CsvImportModal onClose={() => setShowCsv(false)} onImport={importRows} />}
      {detail && <ClientDetailModal client={detail} onClose={() => setDetail(null)} onSave={updateClient} onDelete={() => removeClient(detail.id)} onChange={onChange} />}
    </div>
  );
}

function ClientFormModal({ onClose, onSave }) {
  const [form, setForm] = useState({ name: "", email: "", phone: "", entity_type: ENTITY_TYPES[0] });
  return (
    <Modal title="Add client" onClose={onClose}>
      <Field label="Client name"><input style={inputStyle} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Harborline Cafe Pty Ltd" /></Field>
      <Field label="Email"><input style={inputStyle} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="accounts@client.com.au" /></Field>
      <Field label="Phone"><input style={inputStyle} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="04xx xxx xxx" /></Field>
      <Field label="Entity type">
        <select style={inputStyle} value={form.entity_type} onChange={(e) => setForm({ ...form, entity_type: e.target.value })}>
          {ENTITY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </Field>
      <div className="flex justify-end gap-2 mt-2"><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn onClick={() => form.name && onSave(form)}>Save client</Btn></div>
    </Modal>
  );
}

function CsvImportModal({ onClose, onImport }) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState([]);
  const fileRef = useRef(null);
  function handleFile(e) {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => { setText(ev.target.result); setPreview(parseCsv(ev.target.result)); };
    reader.readAsText(file);
  }
  return (
    <Modal title="Import clients from CSV" onClose={onClose} wide>
      <div className="flex items-center justify-between mb-4">
        <span style={{ fontSize: 13, color: "#6B6B63" }}>Format: Client Name, Email, Phone, Entity Type</span>
        <Btn variant="ghost" size="sm" icon={Download} onClick={downloadCsvTemplate}>Download template</Btn>
      </div>
      <div onClick={() => fileRef.current?.click()} className="flex flex-col items-center justify-center rounded-lg mb-4 cursor-pointer" style={{ border: "1.5px dashed #C9C7BE", padding: "28px 16px", backgroundColor: "#FAFAF8" }}>
        <FileUp size={22} color="#6B6B63" />
        <span style={{ fontSize: 13, color: "#6B6B63", marginTop: 8 }}>Click to upload a .csv file</span>
        <input ref={fileRef} type="file" accept=".csv" onChange={handleFile} style={{ display: "none" }} />
      </div>
      <Field label="Or paste CSV text">
        <textarea rows={5} style={{ ...inputStyle, fontFamily: "'IBM Plex Mono', monospace", fontSize: 12.5 }} value={text}
          onChange={(e) => { setText(e.target.value); setPreview(parseCsv(e.target.value)); }}
          placeholder={"Client Name,Email,Phone,Entity Type\nExample Pty Ltd,accounts@example.com.au,0400 000 000,Company"} />
      </Field>
      {preview.length > 0 && (
        <div className="mb-4 rounded-lg overflow-hidden" style={{ border: "1px solid #E4E2DC" }}>
          <div className="px-3 py-2" style={{ backgroundColor: "#FAFAF8", fontSize: 12, fontWeight: 600, color: "#6B6B63" }}>{preview.length} row{preview.length === 1 ? "" : "s"} ready to import</div>
          {preview.slice(0, 5).map((r, i) => (
            <div key={i} className="px-3 py-1.5 flex gap-3" style={{ fontSize: 12.5, borderTop: "1px solid #F0EFEA" }}>
              <span style={{ fontWeight: 600 }}>{r.name}</span><span style={{ color: "#6B6B63" }}>{r.email}</span><span style={{ color: "#6B6B63" }}>{r.entity_type}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-end gap-2"><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn onClick={() => preview.length && onImport(preview)}>Import {preview.length || ""} clients</Btn></div>
    </Modal>
  );
}

function ClientDetailModal({ client, onClose, onSave, onDelete, onChange }) {
  const [form, setForm] = useState(client);
  const fileRef = useRef(null);

  async function handleFiles(e) {
    const files = Array.from(e.target.files);
    const rows = files.map((f) => ({ client_id: client.id, file_name: f.name, storage_path: `demo/${client.id}/${f.name}` }));
    await supabase.from("documents").insert(rows);
    onChange();
    onClose();
  }
  async function removeDoc(id) {
    await supabase.from("documents").delete().eq("id", id);
    onChange();
  }

  return (
    <Modal title={client.name} onClose={onClose} wide>
      <div className="grid grid-cols-2 gap-x-4">
        <Field label="Client name"><input style={inputStyle} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Entity type">
          <select style={inputStyle} value={form.entity_type} onChange={(e) => setForm({ ...form, entity_type: e.target.value })}>
            {ENTITY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Email"><input style={inputStyle} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Phone"><input style={inputStyle} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
      </div>

      <div className="mt-2 mb-2" style={{ fontSize: 12, fontWeight: 600, color: "#6B6B63", textTransform: "uppercase", letterSpacing: "0.03em" }}>Documents</div>
      <div onClick={() => fileRef.current?.click()} className="flex items-center justify-center gap-2 rounded-lg mb-2 cursor-pointer" style={{ border: "1.5px dashed #C9C7BE", padding: "14px", backgroundColor: "#FAFAF8" }}>
        <Upload size={15} color="#6B6B63" /><span style={{ fontSize: 12.5, color: "#6B6B63" }}>Upload documents</span>
        <input ref={fileRef} type="file" multiple onChange={handleFiles} style={{ display: "none" }} />
      </div>
      <div style={{ fontSize: 11, color: "#A5A49B", marginBottom: 12 }}>
        File names are recorded in the documents table. Wire a Supabase Storage bucket next to store the actual files.
      </div>
      {(client.documents || []).length > 0 && (
        <div className="rounded-lg overflow-hidden mb-4" style={{ border: "1px solid #E4E2DC" }}>
          {client.documents.map((d, i) => (
            <div key={d.id} className="px-3 py-2 flex items-center justify-between" style={{ borderTop: i ? "1px solid #F0EFEA" : "none" }}>
              <div className="flex items-center gap-2"><FileText size={14} color="#6B6B63" /><span style={{ fontSize: 12.5 }}>{d.file_name}</span></div>
              <button onClick={() => removeDoc(d.id)} aria-label="Remove file"><Trash2 size={13} color="#A5A49B" /></button>
            </div>
          ))}
        </div>
      )}

      <div className="flex justify-between mt-4">
        <Btn variant="danger" icon={Trash2} onClick={onDelete}>Delete client</Btn>
        <div className="flex gap-2"><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn onClick={() => onSave(form)}>Save changes</Btn></div>
      </div>
    </Modal>
  );
}

/* --------------------------------- Tasks view ------------------------------ */

function TasksView({ tasks, clients, staff, isAdmin, onChange }) {
  const [showAdd, setShowAdd] = useState(false);
  const [filterAssignee, setFilterAssignee] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");

  async function addTask(task) {
    await supabase.from("tasks").insert(task);
    setShowAdd(false); onChange();
  }
  async function updateStatus(id, status) {
    await supabase.from("tasks").update({ status }).eq("id", id);
    onChange();
  }
  async function removeTask(id) {
    await supabase.from("tasks").delete().eq("id", id);
    onChange();
  }

  const filtered = tasks.filter((t) => {
    if (filterAssignee !== "all" && t.assignee_id !== filterAssignee) return false;
    if (filterStatus !== "all" && t.status !== filterStatus) return false;
    return true;
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-4 gap-3">
        <div className="flex items-center gap-2">
          <Filter size={14} color="#A5A49B" />
          <select style={{ ...inputStyle, width: 160 }} value={filterAssignee} onChange={(e) => setFilterAssignee(e.target.value)}>
            <option value="all">All assignees</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select style={{ ...inputStyle, width: 150 }} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="all">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        {isAdmin && <Btn icon={Plus} onClick={() => setShowAdd(true)}>New task</Btn>}
      </div>
      <TaskTable tasks={filtered} clients={clients} staff={staff} onStatusChange={updateStatus} onDelete={isAdmin ? removeTask : null} />
      {showAdd && <TaskFormModal clients={clients} staff={staff} onClose={() => setShowAdd(false)} onSave={addTask} />}
    </div>
  );
}

function TaskTable({ tasks, clients, staff, onStatusChange, onDelete }) {
  return (
    <div className="rounded-lg overflow-hidden" style={{ backgroundColor: "#FFFFFF", border: "1px solid #E4E2DC" }}>
      <table className="w-full" style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ backgroundColor: "#FAFAF8", borderBottom: "1px solid #E4E2DC" }}>
            {["Task", "Client", "Type", "Due", "Assignee", "Status", ""].map((h) => (
              <th key={h} className="text-left px-4 py-2.5" style={{ fontSize: 11.5, color: "#6B6B63", textTransform: "uppercase", letterSpacing: "0.03em", fontWeight: 600 }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tasks.map((t) => {
            const client = clients.find((c) => c.id === t.client_id);
            const assignee = staff.find((s) => s.id === t.assignee_id);
            const overdue = isOverdue(t);
            return (
              <tr key={t.id} style={{ borderBottom: "1px solid #F0EFEA" }}>
                <td className="px-4 py-3" style={{ fontSize: 13.5, fontWeight: 600 }}>{t.title}</td>
                <td className="px-4 py-3" style={{ fontSize: 12.5, color: "#6B6B63" }}>{client?.name || "—"}</td>
                <td className="px-4 py-3"><TypeTag type={t.type} /></td>
                <td className="px-4 py-3" style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12.5, color: overdue ? "#A8402F" : "#1C2321" }}>{fmtDate(t.due_date)}{overdue && " ·  overdue"}</td>
                <td className="px-4 py-3" style={{ fontSize: 12.5, color: "#6B6B63" }}>{assignee?.name || "Unassigned"}</td>
                <td className="px-4 py-3">
                  <select value={t.status} onChange={(e) => onStatusChange(t.id, e.target.value)}
                    style={{ border: "1px solid #E4E2DC", borderRadius: 6, padding: "4px 8px", fontSize: 12, backgroundColor: STATUS_STYLE[t.status].bg, color: STATUS_STYLE[t.status].fg, fontWeight: 600 }}>
                    {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </td>
                <td className="px-4 py-3 text-right">{onDelete && <button onClick={() => onDelete(t.id)} aria-label="Delete task"><Trash2 size={14} color="#A5A49B" /></button>}</td>
              </tr>
            );
          })}
          {tasks.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center" style={{ color: "#A5A49B", fontSize: 13 }}>No tasks match these filters.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function TaskFormModal({ clients, staff, onClose, onSave }) {
  const [form, setForm] = useState({
    title: "", client_id: clients[0]?.id || null, type: TASK_TYPES[0],
    due_date: todayISO(), status: "Not Started", assignee_id: staff.find((s) => s.role === "Staff")?.id || null, notes: "",
  });
  return (
    <Modal title="New task" onClose={onClose} wide>
      <Field label="Task title"><input style={inputStyle} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. BAS Lodgement - Q1 FY27" /></Field>
      <div className="grid grid-cols-2 gap-x-4">
        <Field label="Client">
          <select style={inputStyle} value={form.client_id || ""} onChange={(e) => setForm({ ...form, client_id: e.target.value })}>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Task type">
          <select style={inputStyle} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            {TASK_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Due date"><input type="date" style={inputStyle} value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></Field>
        <Field label="Assignee">
          <select style={inputStyle} value={form.assignee_id || ""} onChange={(e) => setForm({ ...form, assignee_id: e.target.value })}>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.role})</option>)}
          </select>
        </Field>
      </div>
      <Field label="Notes (optional)"><textarea rows={2} style={inputStyle} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
      <div style={{ fontSize: 11, color: "#A5A49B", marginBottom: 12 }}>Once the email/calendar automation is wired up, saving this will notify the assignee and add a deadline block to their calendar.</div>
      <div className="flex justify-end gap-2"><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn onClick={() => form.title && onSave(form)}>Create task</Btn></div>
    </Modal>
  );
}

/* -------------------------------- Team view -------------------------------- */

function TeamView({ staff, tasks, timeLogs, onChange }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <span style={{ fontSize: 13, color: "#6B6B63" }}>{staff.length} team member{staff.length === 1 ? "" : "s"}</span>
        <span style={{ fontSize: 11.5, color: "#A5A49B" }}>New members join via the sign-up screen and default to Staff.</span>
      </div>
      <div className="rounded-lg overflow-hidden" style={{ backgroundColor: "#FFFFFF", border: "1px solid #E4E2DC" }}>
        {staff.map((s, i) => {
          const openTasks = tasks.filter((t) => t.assignee_id === s.id && t.status !== "Completed").length;
          const clockedIn = timeLogs.some((l) => l.staff_id === s.id && !l.clock_out);
          return (
            <div key={s.id} className="px-4 py-3 flex items-center justify-between" style={{ borderTop: i ? "1px solid #F0EFEA" : "none" }}>
              <div className="flex items-center gap-3">
                <div style={{ width: 32, height: 32, borderRadius: 999, backgroundColor: "#EAF0EC", color: "#14453D", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 600 }}>{s.name.split(" ").map((n) => n[0]).join("")}</div>
                <div><div style={{ fontSize: 13.5, fontWeight: 600 }}>{s.name}</div><div style={{ fontSize: 12, color: "#6B6B63" }}>{s.email}</div></div>
              </div>
              <div className="flex items-center gap-4">
                {clockedIn && <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium" style={{ backgroundColor: "#E4EDE9", color: "#14453D" }}><span style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: "#14453D", display: "inline-block" }} />Clocked in</span>}
                <span style={{ fontSize: 12, color: "#6B6B63" }}>{openTasks} open task{openTasks === 1 ? "" : "s"}</span>
                <RoleSelect staff={s} onChange={onChange} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RoleSelect({ staff, onChange }) {
  async function setRole(role) {
    await supabase.from("profiles").update({ role }).eq("id", staff.id);
    onChange();
  }
  return (
    <select value={staff.role} onChange={(e) => setRole(e.target.value)}
      style={{ fontSize: 11.5, fontWeight: 600, borderRadius: 999, padding: "3px 10px", border: "none", backgroundColor: staff.role === "Admin" ? "#FBF1DC" : "#EFEEE9", color: staff.role === "Admin" ? "#8A6A16" : "#6B6B63" }}>
      <option value="Staff">Staff</option>
      <option value="Admin">Admin</option>
    </select>
  );
}

/* ------------------------------ Timesheets view ----------------------------- */

function TimesheetsView({ staff, timeLogs }) {
  const [filterStaff, setFilterStaff] = useState("all");
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);

  const rows = timeLogs.filter((l) => filterStaff === "all" || l.staff_id === filterStaff);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const weekMsByStaff = {};
  timeLogs.filter((l) => l.date >= weekAgo).forEach((l) => {
    const end = l.clock_out ? new Date(l.clock_out).getTime() : now;
    weekMsByStaff[l.staff_id] = (weekMsByStaff[l.staff_id] || 0) + (end - new Date(l.clock_in).getTime());
  });

  return (
    <div>
      <div className="grid gap-4 mb-6" style={{ gridTemplateColumns: `repeat(${Math.min(staff.length || 1, 4)}, 1fr)` }}>
        {staff.map((s) => <StatCard key={s.id} label={`${s.name.split(" ")[0]} · last 7 days`} value={fmtDuration(weekMsByStaff[s.id] || 0)} />)}
      </div>
      <div className="flex items-center gap-2 mb-4">
        <Filter size={14} color="#A5A49B" />
        <select style={{ ...inputStyle, width: 180 }} value={filterStaff} onChange={(e) => setFilterStaff(e.target.value)}>
          <option value="all">All team members</option>
          {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div className="rounded-lg overflow-hidden" style={{ backgroundColor: "#FFFFFF", border: "1px solid #E4E2DC" }}>
        <table className="w-full" style={{ borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ backgroundColor: "#FAFAF8", borderBottom: "1px solid #E4E2DC" }}>
              {["Team member", "Date", "Clock in", "Clock out", "Duration"].map((h) => (
                <th key={h} className="text-left px-4 py-2.5" style={{ fontSize: 11.5, color: "#6B6B63", textTransform: "uppercase", letterSpacing: "0.03em", fontWeight: 600 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => {
              const person = staff.find((s) => s.id === l.staff_id);
              const end = l.clock_out ? new Date(l.clock_out).getTime() : now;
              const ms = end - new Date(l.clock_in).getTime();
              return (
                <tr key={l.id} style={{ borderBottom: "1px solid #F0EFEA" }}>
                  <td className="px-4 py-3" style={{ fontSize: 13.5, fontWeight: 600 }}>{person?.name || "—"}</td>
                  <td className="px-4 py-3" style={{ fontSize: 12.5, color: "#6B6B63" }}>{fmtDate(l.date)}</td>
                  <td className="px-4 py-3" style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12.5 }}>{fmtTime(l.clock_in)}</td>
                  <td className="px-4 py-3" style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12.5 }}>{l.clock_out ? fmtTime(l.clock_out) : <span style={{ color: "#14453D", fontWeight: 600 }}>In progress</span>}</td>
                  <td className="px-4 py-3" style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12.5 }}>{fmtDuration(ms)}</td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center" style={{ color: "#A5A49B", fontSize: 13 }}>No time logged yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------ Staff dashboard ----------------------------- */

function StaffDashboard({ tasks, clients, onChange }) {
  const overdue = tasks.filter(isOverdue).length;
  const open = tasks.filter((t) => t.status !== "Completed").length;
  const done = tasks.filter((t) => t.status === "Completed").length;

  async function updateStatus(id, status) {
    await supabase.from("tasks").update({ status }).eq("id", id);
    onChange();
  }

  return (
    <div>
      <div className="grid grid-cols-3 gap-4 mb-6">
        <StatCard label="Open tasks" value={open} />
        <StatCard label="Overdue" value={overdue} tone={overdue > 0 ? "#A8402F" : "#1C2321"} />
        <StatCard label="Completed" value={done} tone="#14453D" />
      </div>
      <TaskTable tasks={tasks} clients={clients} staff={[]} onStatusChange={updateStatus} onDelete={null} />
    </div>
  );
}
