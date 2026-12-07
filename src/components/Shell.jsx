import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useStore } from "../lib/store";
import { can } from "../lib/perm";
import { assetFile } from "../lib/supabase";
import { IChart, IDoc, IHome, IKanban, IPlay, IPlug, ICar, IOut, IChevL, IChevR, IMore } from "./icons";
import { Loading, Toasts } from "./bits";

const NAV = [
  { to: "/", icon: <IHome />, tip: "Inicio", end: true, sec: "inicio" },
  { to: "/pipeline", icon: <IKanban />, tip: "Embudo", sec: "pipeline" },
  { to: "/direccion", icon: <IChart />, tip: "Dirección", sec: "direccion" },
  { to: "/catalogo", icon: <ICar />, tip: "Catálogo", sec: "catalogo" },
  { to: "/cotizaciones", icon: <IDoc />, tip: "Cotizaciones", sec: "cotizaciones" },
  { to: "/demo", icon: <IPlay />, tip: "Centro de demo", sec: "demo" },
  { to: "/integraciones", icon: <IPlug />, tip: "Integraciones", sec: "integraciones" },
];

export function ViewAs() {
  const { viewAs, setViewAs, vendedores } = useStore();
  const val = viewAs.role === "vendedor" ? `v:${viewAs.sellerId || vendedores[0]?.id}` : viewAs.role;
  return (
    <label className="pill" style={{ paddingRight: 8 }}>
      <span className="faint" style={{ fontWeight: 600 }}>Ver como</span>
      <select aria-label="Ver como" value={val} onChange={(e) => {
        const v = e.target.value;
        setViewAs(v.startsWith("v:") ? { role: "vendedor", sellerId: v.slice(2) } : { role: v });
      }} style={{ border: 0, background: "transparent", fontWeight: 700, outline: "none" }}>
        <option value="director">Dirección · Roberto Aldana</option>
        <option value="gerente">Gerente Jetour · Mónica Rivas</option>
        {vendedores.map((s) => <option key={s.id} value={`v:${s.id}`}>Asesor · {s.name}</option>)}
      </select>
    </label>
  );
}

export function BrandSwitch() {
  const { brands } = useStore();
  return (
    <div className="seg" role="group" aria-label="Marca">
      {brands.slice(0, 6).map((b) => (
        <button key={b.id} className={b.active ? "on" : ""} disabled={!b.active} title={b.active ? b.name : `${b.name} · próximamente`} style={!b.active ? { opacity: 0.45, cursor: "not-allowed" } : undefined}>
          {b.name}{!b.active && " 🔒"}
        </button>
      ))}
      <button disabled style={{ opacity: 0.45 }} title="Ferrari, Lotus, Maserati, Lynk & Co, AODES · próximamente">+5</button>
    </div>
  );
}

export function TopBar({ title, crumbs, children }) {
  return (
    <div className="top">
      <div className="title"><span className="crumbs">{crumbs || "Grupo Los Tres · Jetour"}</span><h1>{title}</h1></div>
      {children}
      <ViewAs />
    </div>
  );
}

export function Guard({ sec, children }) {
  const { viewAs } = useStore();
  if (can(viewAs.role, sec)) return children;
  return (
    <>
      <TopBar title="Sin acceso" crumbs="Permisos por rol" />
      <div className="card"><h2>Esta sección no está disponible para su rol</h2><p className="muted" style={{ margin: 0 }}>Cambie a un rol con acceso desde «Ver como», o vuelva al inicio.</p></div>
    </>
  );
}

function Login() {
  const { signIn } = useStore();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try { await signIn(email, password); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 16 }}>
      <form className="card" onSubmit={submit} style={{ width: "100%", maxWidth: 360, gap: 14 }}>
        <img src={assetFile("glt_icon.png")} alt="Grupo Los Tres" style={{ width: 48 }} />
        <h2 style={{ margin: 0 }}>Entrar a GLT Connect</h2>
        <label className="field"><span>Correo</span>
          <input className="inp" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field"><span>Contraseña</span>
          <input className="inp" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {err && <p role="alert" style={{ margin: 0, color: "var(--bad)", fontSize: 13 }}>{err}</p>}
        <button className="btn" type="submit" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
        <p className="faint" style={{ margin: 0, fontSize: 12 }}>¿No tiene usuario u olvidó su contraseña? Pídalo a soporte de Madame.</p>
      </form>
    </div>
  );
}

// El menú abierto (con nombres) o cerrado (solo íconos) se recuerda en este navegador; la primera vez sale abierto (#4281)
const leerAbierto = () => { try { return localStorage.getItem("glt-side-open") !== "0"; } catch { return true; } };

export default function Shell() {
  const { ready, error, viewAs, session, signOut } = useStore();
  const loc = useLocation();
  const [open, setOpen] = useState(leerAbierto);
  const [mas, setMas] = useState(false);
  useEffect(() => { setMas(false); }, [loc.pathname]);
  if (session === undefined) return <Loading text="Conectando con GLT Connect…" />;
  if (!session) return <Login />;
  const toggle = () => setOpen((o) => { try { localStorage.setItem("glt-side-open", o ? "0" : "1"); } catch { /* sin almacenamiento */ } return !o; });
  const email = session.user?.email || "";
  const items = NAV.filter((n) => can(viewAs.role, n.sec));
  // En el celular caben 4 secciones y «Más»; con 7 secciones y Salir, Salir quedaba fuera de la pantalla
  const enBarra = items.slice(0, 4), enMas = items.slice(4);
  const activa = (n, isActive) => isActive || (n.to === "/pipeline" && loc.pathname.startsWith("/lead"));
  const link = (n, extra = "") => (
    <NavLink key={n.to} to={n.to} end={n.end} aria-label={n.tip} className={({ isActive }) => [extra, activa(n, isActive) ? "active" : ""].join(" ").trim()}>
      {n.icon}<span className="lbl">{n.tip}</span><span className="tip">{n.tip}</span>
    </NavLink>
  );
  return (
    <div className={"shell" + (open ? " side-open" : "")}>
      <nav className="side" aria-label="Navegación">
        <div className="logo"><img src={assetFile("glt_icon.png")} alt="Grupo Los Tres" /></div>
        <button type="button" className="side-btn side-toggle solo-escritorio" onClick={toggle} aria-expanded={open} aria-label={open ? "Ocultar nombres" : "Mostrar nombres"}>
          {open ? <IChevL /> : <IChevR />}<span className="lbl">Ocultar nombres</span><span className="tip">Mostrar nombres</span>
        </button>
        {enBarra.map((n) => link(n))}
        {enMas.map((n) => link(n, "solo-escritorio"))}
        {/* «Más» siempre está en el celular: ahí va Cerrar sesión */}
        <button type="button" className="side-btn solo-celular" onClick={() => setMas((m) => !m)} aria-expanded={mas} aria-label="Más opciones">
          <IMore /><span className="lbl">Más</span>
        </button>
        <div className="spacer" />
        {open && email && <div className="side-cuenta solo-escritorio" title={email}>{email}</div>}
        <button type="button" className="side-btn solo-escritorio" onClick={signOut} aria-label="Cerrar sesión">
          <IOut /><span className="lbl">Cerrar sesión</span><span className="tip">Cerrar sesión{email ? ` · ${email}` : ""}</span>
        </button>
      </nav>
      {mas && (
        <div className="side-mas" role="menu" aria-label="Más opciones">
          {enMas.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} role="menuitem" className={({ isActive }) => (activa(n, isActive) ? "active" : "")}>{n.icon}{n.tip}</NavLink>
          ))}
          {email && <div className="cuenta">{email}</div>}
          <button type="button" role="menuitem" onClick={signOut}><IOut />Cerrar sesión</button>
        </div>
      )}
      <main className="main">
        {error ? <div className="card"><h2>No se pudo conectar</h2><p className="muted">{error}</p></div> : ready ? <Outlet /> : <Loading text="Conectando con GLT Connect…" />}
      </main>
      <Toasts />
    </div>
  );
}
