import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Eye, KeyRound, LockKeyhole, Mail, ShieldCheck, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useFamilyDemo } from "./app-shell";
import { ensureFamilySpace } from "@/lib/family-api";

type AuthUser = { id: string; email?: string; user_metadata?: { full_name?: string } };
type AuthResponse = { access_token?: string; refresh_token?: string; user?: AuthUser; msg?: string; message?: string; error_description?: string; error?: string };

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const SESSION_KEY = "familia-segura-auth-session";

async function authRequest(path: string, body: Record<string, unknown>): Promise<AuthResponse> {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("A conexão com o Supabase não está configurada na hospedagem.");
  const response = await fetch(`${SUPABASE_URL.replace(/\/$/, "")}/auth/v1/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as AuthResponse;
  if (!response.ok) throw new Error(data.msg || data.message || data.error_description || data.error || "Não foi possível concluir a autenticação.");
  return data;
}

export function LoginRealScreen() {
  const { dark, toggleTheme } = useFamilyDemo();
  const [signup, setSignup] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [signedIn, setSignedIn] = useState<AuthUser | null>(null);
  const [confirmation, setConfirmation] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) {
        const session = JSON.parse(raw) as { user?: AuthUser };
        if (session.user) setSignedIn(session.user);
      }
    } catch {
      sessionStorage.removeItem(SESSION_KEY);
    }
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setConfirmation(false);
    try {
      if (signup) {
        const result = await authRequest("signup", {
          email: email.trim().toLowerCase(),
          password,
          data: { full_name: fullName.trim() },
        });
        if (result.access_token && result.user) {
          const family = await ensureFamilySpace(result.access_token, result.user.id, fullName);
          sessionStorage.setItem(SESSION_KEY, JSON.stringify({ access_token: result.access_token, refresh_token: result.refresh_token, user: result.user, family }));
          setSignedIn(result.user);
          toast.success("Conta e espaço familiar criados.");
        } else {
          setConfirmation(true);
        }
      } else {
        const result = await authRequest("token?grant_type=password", {
          email: email.trim().toLowerCase(),
          password,
        });
        if (!result.access_token || !result.user) throw new Error("O Supabase não retornou uma sessão válida.");
        const family = await ensureFamilySpace(result.access_token, result.user.id, result.user.user_metadata?.full_name);
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({ access_token: result.access_token, refresh_token: result.refresh_token, user: result.user, family }));
        setSignedIn(result.user);
        toast.success("Acesso e espaço familiar carregados.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro inesperado na autenticação.");
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    sessionStorage.removeItem(SESSION_KEY);
    setSignedIn(null);
    setPassword("");
    toast.success("Sessão removida deste navegador.");
  }

  return <div className="login-page">
    <header><Link to="/" className="login-brand"><span className="brand-mark"><ShieldCheck /></span>Família Segura</Link><Button variant="ghost" size="icon" aria-label={dark ? "Usar tema claro" : "Usar tema escuro"} onClick={toggleTheme}>{dark ? "☀" : "☾"}</Button></header>
    <main className="login-content">
      <span className="login-emblem"><ShieldCheck size={39} /></span>
      <h1>{signedIn ? "Acesso confirmado." : signup ? "O cuidado começa aqui." : "Seu espaço de confiança."}</h1>
      {signedIn ? <>
        <p>Você está autenticado como <strong>{signedIn.email}</strong>.</p>
        <div className="login-feedback"><ShieldCheck size={28}/><h2>Conta conectada</h2><p>Autenticação Supabase ativa. A integração dos dados familiares e dispositivos será a próxima etapa.</p><Button onClick={signOut} variant="outline">Sair da conta</Button></div>
      </> : <>
        <p>{signup ? "Crie a conta do responsável pela família." : "Entre com sua conta para continuar."}</p>
        <div className="login-tabs"><Button variant={!signup ? "secondary" : "ghost"} onClick={() => { setSignup(false); setConfirmation(false); }}>Entrar</Button><Button variant={signup ? "secondary" : "ghost"} onClick={() => { setSignup(true); setConfirmation(false); }}>Criar conta</Button></div>
        {confirmation ? <div className="login-feedback"><Mail size={28}/><h2>Confirme seu e-mail</h2><p>O Supabase recebeu o cadastro. Acesse sua caixa de entrada e confirme o endereço antes de entrar.</p><Button onClick={() => { setSignup(false); setConfirmation(false); }}>Voltar para entrar</Button></div> : <form onSubmit={submit}>
          {signup && <label>Nome do responsável<div className="input-icon"><UserRound size={17}/><Input name="name" autoComplete="name" placeholder="Seu nome" value={fullName} onChange={e => setFullName(e.target.value)} required maxLength={80}/></div></label>}
          <label>E-mail<div className="input-icon"><Mail size={17}/><Input name="email" type="email" autoComplete="email" placeholder="seu@email.com" value={email} onChange={e => setEmail(e.target.value)} required/></div></label>
          <label>Senha<div className="input-icon"><KeyRound size={17}/><Input name="password" type={showPassword ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"} minLength={8} placeholder="Pelo menos 8 caracteres" value={password} onChange={e => setPassword(e.target.value)} required/><Button variant="ghost" size="icon" type="button" aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} onClick={() => setShowPassword(!showPassword)}><Eye/></Button></div></label>
          <Button className="w-full" type="submit" disabled={busy}>{busy ? "Aguarde..." : signup ? "Criar conta" : "Entrar"}<ArrowRight/></Button>
          <p className="helper login-disclaimer"><LockKeyhole size={13}/> Conexão direta com Supabase Auth. Sua senha não é armazenada pelo painel.</p>
        </form>}
      </>}
      <div className="login-divider"><span>ou conheça o painel</span></div>
      <Button variant="outline" className="w-full" asChild><Link to="/">Voltar ao painel <ArrowRight/></Link></Button>
      <p className="login-privacy"><LockKeyhole size={14}/>Privacidade desde o primeiro passo.</p>
      <Link className="privacy-text-link" to="/privacidade">Permissões e privacidade</Link>
    </main>
    <footer>Painel web instalável · autenticação Supabase</footer>
  </div>;
}
