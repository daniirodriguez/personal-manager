"use client"

import { createContext, useContext, useState, useEffect } from "react"
import type { Session } from "@supabase/supabase-js"
import { supabase } from "@/lib/supabase"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Lock, Mail, LogOut } from "lucide-react"

// Roles que dan acceso. Se asignan en Supabase (app_metadata.role) y el
// usuario no puede cambiárselos. Una cuenta sin uno de estos roles no entra:
// el backend aplica la misma regla, esto solo evita mostrarle la aplicación.
const ROLES_WITH_ACCESS = ['admin', 'guest']

function roleFromSession(session: Session | null): string | null {
  const role: unknown = session?.user?.app_metadata?.role
  return typeof role === 'string' && ROLES_WITH_ACCESS.includes(role) ? role : null
}

const UserRoleContext = createContext<string>('guest')

/** Rol del usuario con sesión iniciada: 'admin' o 'guest'. */
export function useUserRole(): string {
  return useContext(UserRoleContext)
}

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [userRole, setUserRole] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [emailInput, setEmailInput] = useState("")
  const [passwordInput, setPasswordInput] = useState("")
  const [loginError, setLoginError] = useState("")

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setUserRole(roleFromSession(session))
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      setUserRole(roleFromSession(session))
    })

    return () => subscription.unsubscribe()
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginError("")
    const { error } = await supabase.auth.signInWithPassword({
      email: emailInput,
      password: passwordInput,
    })
    if (error) setLoginError("Correo o contraseña incorrectos.")
  }

  if (loading) {
    return <div className="flex h-screen items-center justify-center text-sm text-muted-foreground">Cargando drrsneakers...</div>
  }

  // EL MURO: Si no hay sesión, bloquea TODA la pantalla
  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4 bg-muted/20">
        <div className="w-full max-w-md p-8 rounded-2xl bg-card border border-border shadow-xl space-y-6">
          <div className="space-y-2 text-center">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">drrsneakers</h1>
            <p className="text-sm text-muted-foreground">Acceso restringido. Introduce tus credenciales.</p>
          </div>
          {loginError && <div className="p-3 text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg text-center">{loginError}</div>}
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Correo electrónico</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input type="email" placeholder="tucorreo@email.com" value={emailInput} onChange={(e) => setEmailInput(e.target.value)} required className="pl-9" />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Contraseña</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input type="password" placeholder="••••••••" value={passwordInput} onChange={(e) => setPasswordInput(e.target.value)} required className="pl-9" />
              </div>
            </div>
            <Button type="submit" className="w-full font-medium">Entrar al Sistema</Button>
          </form>
        </div>
      </div>
    )
  }

  // Sesión válida pero sin rol asignado: no se muestra nada de la aplicación.
  if (!userRole) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4 bg-muted/20">
        <div className="w-full max-w-md p-8 rounded-2xl bg-card border border-border shadow-xl space-y-6 text-center">
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Sin acceso</h1>
            <p className="text-sm text-muted-foreground">
              Has iniciado sesión como {session.user?.email}, pero esta cuenta no tiene permiso para usar la aplicación.
            </p>
          </div>
          <Button variant="outline" className="w-full font-medium" onClick={() => supabase.auth.signOut()}>
            <LogOut className="size-4" />
            Cerrar sesión
          </Button>
        </div>
      </div>
    )
  }

  // Si está logueado y tiene rol, carga la aplicación normal y añade un botón flotante abajo a la derecha para cerrar sesión
  return (
    <UserRoleContext.Provider value={userRole}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex items-center gap-3 bg-card border border-border shadow-lg px-4 py-2 rounded-full">
        <span className="text-xs font-semibold">
          {userRole === 'admin' ? '👑 Modo Admin' : '👁️ Modo Invitado'}
        </span>
        <Button variant="destructive" size="sm" className="h-7 px-3 text-xs rounded-full" onClick={() => supabase.auth.signOut()}>
          Salir
        </Button>
      </div>
    </UserRoleContext.Provider>
  )
}
