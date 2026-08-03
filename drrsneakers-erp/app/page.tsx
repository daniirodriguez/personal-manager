// @ts-nocheck
"use client"

import { useState, useEffect } from "react"
import { createClient } from '@supabase/supabase-js'
import { Inventory } from "@/components/inventory" // Asegúrate de que esta ruta coincida con tu proyecto
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Lock, Mail } from "lucide-react"

const supabaseUrl = 'https://TU-PROYECTO.supabase.co'
const supabaseAnonKey = 'sb_publishable_...'
const supabase = createClient(supabaseUrl, supabaseAnonKey)

export default function Page() {
  const [session, setSession] = useState<any>(null)
  const [userRole, setUserRole] = useState<string>('guest')
  const [loading, setLoading] = useState(true)
  const [emailInput, setEmailInput] = useState("")
  const [passwordInput, setPasswordInput] = useState("")
  const [loginError, setLoginError] = useState("")

  useEffect(() => {
    async function checkSession() {
      const { data: { session } } = await supabase.auth.getSession()
      setSession(session)
      if (session?.user?.app_metadata?.role) {
        setUserRole(session.user.app_metadata.role)
      }
      setLoading(false)
    }
    checkSession()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      if (session?.user?.app_metadata?.role) {
        setUserRole(session.user.app_metadata.role)
      } else {
        setUserRole('guest')
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginError("")
    const { data, error } = await supabase.auth.signInWithPassword({
      email: emailInput,
      password: passwordInput,
    })

    if (error) {
      setLoginError("Correo o contraseña incorrectos.")
    }
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    setSession(null)
    setUserRole('guest')
  }

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-muted-foreground text-sm">
        Cargando drrsneakers ERP...
      </div>
    )
  }

  // PANTALLA DE BLOQUEO GLOBAL
  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4 bg-muted/20">
        <div className="w-full max-w-md p-8 rounded-2xl bg-card border border-border shadow-xl space-y-6">
          <div className="space-y-2 text-center">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">drrsneakers ERP</h1>
            <p className="text-sm text-muted-foreground">Acceso restringido. Introduce tus credenciales.</p>
          </div>

          {loginError && (
            <div className="p-3 text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg text-center">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Correo electrónico</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  type="email"
                  placeholder="tucorreo@email.com"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  required
                  className="pl-9 bg-background text-foreground"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Contraseña</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  type="password"
                  placeholder="••••••••"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  required
                  className="pl-9 bg-background text-foreground"
                />
              </div>
            </div>

            <Button type="submit" className="w-full font-medium">
              Entrar al Sistema
            </Button>
          </form>
        </div>
      </div>
    )
  }

  // SI HAY SESIÓN, CARGAMOS EL INVENTARIO Y LE PASAMOS EL ROL
  return (
    <main className="flex flex-col h-screen p-4 md:p-6 bg-background">
      <div className="flex-1 overflow-hidden">
        <Inventory userRole={userRole} onLogout={handleLogout} />
      </div>
    </main>
  )
}