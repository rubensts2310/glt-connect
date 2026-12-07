import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { sb } from "./supabase";

const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

const LEAD_COLS = "id,name,phone,channel,model_id,stage,score,score_breakdown,temperature,qualification,qualification_complete,bot_active,handoff_reason,summary,lost_reason,sale_amount,seller_id,showroom_id,created_at,first_response_at,assigned_at,last_activity_at,next_followup_at,followup_step,won_at,chat_token,reminder_snooze_until";

export function StoreProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  // undefined = revisando, null = sin sesión (pide entrar), objeto = con sesión.
  // Antes la app entraba sola con un usuario demo cuya contraseña iba en el código: cualquiera que abriera
  // la página podía leer y cambiar los leads. Ahora hay que entrar con usuario y contraseña.
  const [session, setSession] = useState(undefined);
  const [leads, setLeads] = useState([]);
  const [sellers, setSellers] = useState([]);
  const [models, setModels] = useState([]);
  const [brands, setBrands] = useState([]);
  const [settings, setSettings] = useState({});
  const [toasts, setToasts] = useState([]);
  const [viewAs, setViewAsState] = useState(() => {
    try { return JSON.parse(localStorage.getItem("glt_viewas")) || { role: "gerente" }; } catch { return { role: "gerente" }; }
  });
  const [tick, setTick] = useState(0);
  const [quotes, setQuotes] = useState([]);
  const [stats, setStats] = useState({});
  const leadsRef = useRef([]);
  leadsRef.current = leads;
  // Para un asesor, solo avisos de sus propios leads
  const mineRef = useRef(() => true);

  const setViewAs = (v) => { setViewAsState(v); try { localStorage.setItem("glt_viewas", JSON.stringify(v)); } catch {} };

  const toast = useCallback((t) => {
    if (t.lead && !t.force && !mineRef.current(t.lead)) return;
    const id = Math.random().toString(36).slice(2);
    setToasts((x) => [...x, { id, ...t }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), t.ms || 5000);
  }, []);

  const loadLeads = useCallback(async () => {
    const { data } = await sb.from("leads").select(LEAD_COLS).order("created_at", { ascending: false }).limit(1000);
    const prev = leadsRef.current;
    if (prev.length && data) {
      const byId = Object.fromEntries(prev.map((l) => [l.id, l]));
      data.forEach((l) => {
        const p = byId[l.id];
        if (!p) toast({ title: "Nuevo lead", body: `${l.name || "Prospecto"} entró por ${l.channel}`, lead: l.id });
        else if (!p.seller_id && l.seller_id && (!mineRef.current.me || l.seller_id === mineRef.current.me)) toast({ force: true, title: "Lead calificado y asignado", body: `${l.name || "Prospecto"} · puntaje ${l.score}`, lead: l.id, kind: "hot" });
      });
    }
    setLeads(data || []);
  }, [toast]);

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session || null));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s || null));
    return () => sub.subscription.unsubscribe();
  }, []);

  const signIn = useCallback(async (email, password) => {
    const { error: e } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (!e) return;
    // Mensajes en español y en usted: los de Supabase llegan en inglés (#4281)
    const m = String(e.message || "");
    if (m === "Invalid login credentials") throw new Error("El correo o la contraseña no coinciden.");
    if (/not confirmed/i.test(m)) throw new Error("Su correo todavía no está confirmado. Revise su bandeja de entrada.");
    if (/rate limit|too many/i.test(m)) throw new Error("Demasiados intentos seguidos. Espere unos minutos y vuelva a intentar.");
    throw new Error("No se pudo entrar. Revise su conexión e intente de nuevo; si sigue igual, avise a soporte.");
  }, []);
  const signOut = useCallback(async () => {
    await sb.auth.signOut();
    setReady(false); setLeads([]); setQuotes([]); setStats({}); setSettings({});
  }, []);

  const hasSession = !!session;
  useEffect(() => {
    if (!hasSession) return;
    let ch, poll, live = false;
    (async () => {
      try {
        const [s, m, b, st] = await Promise.all([
          sb.from("sellers").select("*").order("name"),
          sb.from("models").select("*").order("sort"),
          sb.from("brands").select("*").order("sort"),
          // La llave de entrada de leads no se baja al navegador: solo la usan las edge functions.
          sb.from("settings").select("*").neq("key", "ingest_key"),
        ]);
        setSellers(s.data || []); setModels(m.data || []); setBrands(b.data || []);
        setSettings(Object.fromEntries((st.data || []).map((r) => [r.key, r.value])));
        await loadLeads();
        setReady(true);
        ch = sb.channel("crm")
          .on("postgres_changes", { event: "*", schema: "public", table: "leads" }, (p) => {
            if (p.eventType === "INSERT") {
              setLeads((x) => [p.new, ...x]);
            } else if (p.eventType === "UPDATE") {
              const prev = leadsRef.current.find((l) => l.id === p.new.id);
              if (prev && !prev.seller_id && p.new.seller_id && (!mineRef.current.me || p.new.seller_id === mineRef.current.me)) toast({ force: true, title: "Lead calificado y asignado", body: `${p.new.name || "Nuevo prospecto"} · puntaje ${p.new.score}`, lead: p.new.id, kind: "hot" });
              setLeads((x) => x.map((l) => (l.id === p.new.id ? { ...l, ...p.new } : l)));
            } else if (p.eventType === "DELETE") setLeads((x) => x.filter((l) => l.id !== p.old.id));
          })
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "lead_events" }, (p) => {
            const e = p.new;
            if (e.type === "creado") toast({ title: "Nuevo lead", body: e.detail, lead: e.lead_id });
            if (e.type === "cliente_escribio") toast({ title: "El cliente le escribió", body: e.detail, lead: e.lead_id, kind: "hot" });
            if (e.type === "bot_retoma") toast({ title: "El bot retomó una conversación", body: e.detail, lead: e.lead_id });
            if (["cotizacion_abierta", "test_drive", "quiero_este", "whatsapp"].includes(e.type)) toast({ title: "Actividad del cliente", body: e.detail, lead: e.lead_id, kind: e.type === "quiero_este" ? "hot" : undefined });
            setTick((t) => t + 1);
          })
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => setTick((t) => t + 1))
          .on("postgres_changes", { event: "*", schema: "public", table: "quotes" }, () => setTick((t) => t + 1))
          .subscribe((status) => { live = status === "SUBSCRIBED"; });
        // Respaldo: si el tiempo real no conecta (redes corporativas), refresca cada 6 s
        poll = setInterval(() => { if (!live) { loadLeads(); setTick((t) => t + 1); } }, 6000);
      } catch (e) { setError(e.message); }
    })();
    const iv = setInterval(() => setTick((t) => t + 1), 30000); // refresca relojes de SLA
    return () => { ch && sb.removeChannel(ch); clearInterval(iv); clearInterval(poll); };
  }, [hasSession, loadLeads, toast]);

  // Cotizaciones y estadísticas de mensajes (para recordatorios y rendimiento)
  const loadAux = useCallback(async () => {
    const [q, st] = await Promise.all([
      sb.from("quotes").select("id,lead_id,seller_id,model_id,color,price,currency,status,sent_at,followed_up_at,open_count,first_opened_at,created_at,public_token,valid_until").order("created_at", { ascending: false }).limit(1000),
      sb.from("lead_msg_stats").select("*").limit(2000),
    ]);
    setQuotes(q.data || []);
    setStats(Object.fromEntries((st.data || []).map((r) => [r.lead_id, r])));
  }, []);
  useEffect(() => { if (ready) loadAux(); }, [ready, tick, loadAux]);

  const sellerById = useMemo(() => Object.fromEntries(sellers.map((s) => [s.id, s])), [sellers]);
  const modelById = useMemo(() => Object.fromEntries(models.map((m) => [m.id, m])), [models]);
  const vendedores = sellers.filter((s) => s.role === "vendedor");

  const visibleLeads = useMemo(() => {
    if (viewAs.role === "vendedor") return leads.filter((l) => l.seller_id === (viewAs.sellerId || vendedores[0]?.id));
    return leads;
  }, [leads, viewAs, vendedores]);
  const myId = viewAs.role === "vendedor" ? viewAs.sellerId || vendedores[0]?.id : null;
  mineRef.current = (leadId) => {
    if (!myId) return true;
    const l = leadsRef.current.find((x) => x.id === leadId);
    return !!l && l.seller_id === myId;
  };
  mineRef.current.me = myId;

  const updateLead = useCallback(async (id, patch, event) => {
    setLeads((x) => x.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    await sb.from("leads").update(patch).eq("id", id);
    if (event) await sb.from("lead_events").insert({ lead_id: id, ...event });
    await sb.rpc("compute_score", { p_lead: id });
  }, []);

  const value = {
    session, signIn, signOut,
    ready, error, leads, visibleLeads, sellers, vendedores, models, brands, settings, sellerById, modelById,
    viewAs, setViewAs, toast, toasts, tick, loadLeads, updateLead, quotes, stats, loadAux,
    meId: viewAs.role === "vendedor" ? viewAs.sellerId || vendedores[0]?.id : null,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
