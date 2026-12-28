import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { Bell, ChevronDown, Heart, LayoutDashboard, LogIn, Map, Moon, ShieldCheck, Smartphone, Sun, Users, ExternalLink, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Status } from "./primitives";
const nav = [
  { to: "/", label: "Visão geral", mobile: "Início", icon: LayoutDashboard },
  { to: "/dispositivos", label: "Dispositivos", mobile: "Aparelhos", icon: Smartphone },
  { to: "/mapa", label: "Mapa da família", mobile: "Mapa", icon: Map },
  { to: "/alertas", label: "Alertas", mobile: "Alertas", icon: Bell },
  { to: "/familia", label: "Minha família", mobile: "Família", icon: Users },
] as const;
const DemoContext = createContext({ familyName: "Minha família", setFamilyName: (_name: string) => {}, dark: false, toggleTheme: () => {} });
export function useFamilyDemo() { return useContext(DemoContext); }
export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [dark, setDark] = useState(false);
  const [familyName, setFamilyName] = useState("Minha família");
  useEffect(() => { document.documentElement.classList.toggle("dark", dark); }, [dark]);
  useEffect(() => {
    if (pathname === "/login") return;
    const session = sessionStorage.getItem("familia-segura-auth-session");
    if (!session) window.location.replace("/login");
  }, [pathname]);
  const toggleTheme = () => setDark(v => !v);
  const value = { familyName, setFamilyName, dark, toggleTheme };
  if (pathname === "/login") return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
  return <DemoContext.Provider value={value}><div className="app-layout">
    <aside className="sidebar">
      <Link to="/" className="brand"><span className="brand-mark"><ShieldCheck/></span><span>Família<span className="brand-second">Segura</span></span></Link>
      <div className="family-select"><span className="family-avatar"><Users size={19}/></span><div><strong>{familyName}</strong><span>Espaço privado</span></div><ChevronDown size={15}/></div>
      <p className="nav-caption">ACOMPANHAMENTO</p>
      <nav aria-label="Navegação principal" className="side-nav">{nav.map(item => <Link key={item.to} to={item.to} className={`nav-link ${pathname === item.to || (item.to === "/dispositivos" && pathname.startsWith("/dispositivos/")) ? "active" : ""}`}><item.icon size={20}/><span>{item.label}</span>{item.to === "/dispositivos" && <span className="nav-count">2</span>}</Link>)}</nav>
      <p className="nav-caption second-caption">CUIDADO & TRANSPARÊNCIA</p>
      <Link to="/privacidade" className={`nav-link ${pathname === "/privacidade" ? "active" : ""}`}><ShieldCheck size={20}/>Permissões e privacidade</Link>
      <div className="sidebar-bottom"><div className="privacy-note"><span className="privacy-heart"><Heart size={19}/></span><strong>Cuidar é combinar.</strong><p>Segurança com consentimento.<br/>Privacidade em primeiro lugar.</p><Link to="/privacidade">Nosso compromisso <ExternalLink size={13}/></Link></div><Button variant="ghost" asChild className="account-link"><Link to="/login"><span className="account-avatar">R</span><span><strong>Responsável</strong><small>Entrar ou criar conta</small></span><LogIn size={17}/></Link></Button><div className="sidebar-version">Família Segura <span>Painel conectado</span></div></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div className="desktop-breadcrumb"><span>{familyName}</span><span>/</span><strong>{pathname === "/" ? "Visão geral" : pathname === "/vinculo" ? "Vincular aparelho" : pathname === "/privacidade" ? "Privacidade" : nav.find(n => pathname.startsWith(n.to) && n.to !== "/")?.label ?? "Dispositivo"}</strong></div><Link to="/" className="mobile-brand"><ShieldCheck size={25}/>Família Segura</Link><div className="topbar-actions"><Status kind="safe">Conectado ao painel</Status><Button variant="ghost" size="icon" title={dark ? "Usar tema claro" : "Usar tema escuro"} aria-label={dark ? "Usar tema claro" : "Usar tema escuro"} onClick={toggleTheme}>{dark ? <Sun/> : <Moon/>}</Button><Button variant="ghost" size="icon" asChild><Link to="/alertas" aria-label="Ver alertas"><Bell/></Link></Button><span className="topbar-avatar" aria-label="Responsável demonstrativo">R</span></div></header>
      <main id="conteudo" className="main-content">{children}</main>
      <footer className="page-footer"><span><LockKeyhole size={13}/> Seu espaço de cuidado, com privacidade.</span><span>Painel conectado · status dos aparelhos</span></footer>
    </div>
    <nav aria-label="Navegação no celular" className="bottom-nav">{nav.map(item => <Link key={item.to} to={item.to} className={pathname === item.to || (item.to === "/dispositivos" && pathname.startsWith("/dispositivos/")) ? "active" : ""}><item.icon size={21}/><span>{item.mobile}</span></Link>)}</nav>
  </div></DemoContext.Provider>;
}