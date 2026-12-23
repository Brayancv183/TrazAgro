import { useEffect, useState } from "react";
import { ADMIN_ROLE_NAMES, adminCan, type AdminArea, type AdminMe, type AdminStats } from "@trazagro/shared";
import { api, getToken, setToken, whenExpired } from "./api";
import { Cliente } from "./pages/Cliente";
import { Clientes } from "./pages/Clientes";
import { Login } from "./pages/Login";
import { Ofertas } from "./pages/Ofertas";
import { Pedidos } from "./pages/Pedidos";
import { Planes, Registro } from "./pages/Planes";
import { Prospecto, Prospectos } from "./pages/Prospectos";
import { Resumen } from "./pages/Resumen";
import { Seguimiento, Soporte } from "./pages/Trabajo";
import { Veterinarios } from "./pages/Veterinarios";
import { phone, RoleContext, Toaster } from "./ui";

/** Minutes without touching the panel before it signs out by itself (a computer left open in the office). */
const IDLE_MIN = 30;

type Count = keyof Pick<AdminStats, "followUps" | "openCases" | "vetsPending" | "newOrders">;
const NAV: { title?: string; items: { path: string; name: string; area: AdminArea; count?: Count }[] }[] = [
  { items: [{ path: "resumen", area: "resumen", name: "Resumen" }, { path: "seguimiento", area: "seguimiento", name: "Seguimiento", count: "followUps" }] },
  { title: "CRM", items: [{ path: "clientes", area: "clientes", name: "Clientes" }, { path: "prospectos", area: "prospectos", name: "Prospectos" }, { path: "soporte", area: "soporte", name: "Soporte", count: "openCases" }] },
  { title: "Negocio", items: [{ path: "pedidos", area: "pedidos", name: "Pedidos", count: "newOrders" }, { path: "planes", area: "planes", name: "Planes" }, { path: "ofertas", area: "ofertas", name: "Ofertas" }, { path: "veterinarios", area: "veterinarios", name: "Veterinarios", count: "vetsPending" }] },
  { title: "Seguridad", items: [{ path: "registro", area: "registro", name: "Registro" }] },
];

function useRoute() {
  const read = () => {
    const [path = "", search = ""] = location.hash.replace(/^#\/?/, "").split("?");
    return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(search) };
  };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => { setRoute(read()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export function App() {
  const [signedIn, setSignedIn] = useState(!!getToken());
  const [me, setMe] = useState<AdminMe>();
  const [counts, setCounts] = useState<AdminStats>();
  const { parts, query } = useRoute();
  const [section = "resumen", id] = parts;

  useEffect(() => whenExpired(() => setSignedIn(false)), []);
  useEffect(() => { if (signedIn) api.me().then(setMe).catch(() => undefined); }, [signedIn]);
  // Badges of the menu, refreshed when moving between sections.
  useEffect(() => { if (signedIn) api.stats().then(setCounts).catch(() => undefined); }, [signedIn, section, id]);

  useEffect(() => {
    if (!signedIn) return;
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => { clearTimeout(timer); timer = setTimeout(() => { setToken(null); setSignedIn(false); }, IDLE_MIN * 60_000); };
    const events = ["mousemove", "keydown", "click", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => { clearTimeout(timer); events.forEach((e) => window.removeEventListener(e, reset)); };
  }, [signedIn]);

  if (!signedIn) return <><Login onIn={() => { setSignedIn(true); location.hash = "#/resumen"; }} /><Toaster /></>;

  const signOut = () => { setToken(null); setMe(undefined); setSignedIn(false); };
  const can = (a: AdminArea) => !!me && adminCan(me.role, a);
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((it) => can(it.area)) })).filter((g) => g.items.length);
  const links = groups.flatMap((g) => g.items);
  const page = (() => {
    if (!me) return <div className="empty">Cargando…</div>;
    const here = NAV.flatMap((g) => g.items).find((it) => it.path === section);
    if (here && !can(here.area)) return <div className="card empty">Tu rol en el panel ({ADMIN_ROLE_NAMES[me.role]}) no ve esta sección.</div>;
    switch (section) {
      case "clientes": return id ? <Cliente id={id} /> : <Clientes query={query} />;
      case "prospectos": return id ? <Prospecto id={id} /> : <Prospectos />;
      case "seguimiento": return <Seguimiento />;
      case "pedidos": return <Pedidos />;
      case "soporte": return <Soporte />;
      case "veterinarios": return <Veterinarios />;
      case "ofertas": return <Ofertas />;
      case "planes": return <Planes />;
      case "registro": return <Registro />;
      default: return <Resumen />;
    }
  })();

  return (
    <RoleContext.Provider value={me?.role ?? "soporte"}>
    <div className="shell">
      <aside className="side" aria-label="Menú del panel">
        <div className="brand"><img src="/icono.png" alt="" /> <span>Traz<b>Agro</b></span></div>
        <div className="brand-sub">Panel</div>
        <nav className="nav">
          {groups.map((g, i) => (
            <div key={i} style={{ display: "contents" }}>
              {g.title ? <div className="nav-title">{g.title}</div> : null}
              {g.items.map((it) => {
                const n = it.count && counts ? counts[it.count] : 0;
                return (
                  <a key={it.path} href={`#/${it.path}`} aria-current={section === it.path ? "page" : undefined}>
                    {it.name}{n ? <span className="count" aria-label={`${n} pendientes`}>{n}</span> : null}
                  </a>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="who">
          <span>Entraste como<br /><strong>{me ? phone(me.phone) : "…"}</strong>{me ? <><br />{ADMIN_ROLE_NAMES[me.role]}</> : null}</span>
          <button className="link-btn" onClick={signOut}>Salir</button>
          <button className="link-btn" onClick={async () => {
            if (!confirm("¿Cerrar tu sesión del panel en todos los computadores?")) return;
            await api.logoutAll().catch(() => undefined);
            signOut();
          }}>Salir en todos los computadores</button>
        </div>
      </aside>
      <main className="main">
        <nav className="mobile-nav" aria-label="Secciones">
          {links.map((it) => <a key={it.path} href={`#/${it.path}`} aria-current={section === it.path ? "page" : undefined}>{it.name}</a>)}
        </nav>
        {page}
      </main>
      <Toaster />
    </div>
    </RoleContext.Provider>
  );
}
