"use client"

import { useEffect, useState } from "react"
import { KeyRound, LogOut, ShieldCheck } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"

/** Estado de la verificación en dos pasos de la sesión actual. */
export type MfaStatus =
  | "verified" // la sesión ya pasó el segundo paso (aal2)
  | "challenge" // la cuenta tiene un factor: hay que pedir el código
  | "not-enrolled" // la cuenta no tiene ningún factor configurado

export async function getMfaStatus(): Promise<MfaStatus> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  if (error) throw error
  if (data.currentLevel === "aal2") return "verified"
  if (data.nextLevel === "aal2") return "challenge"
  return "not-enrolled"
}

function Card({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-muted/20">
      <div className="w-full max-w-md p-8 rounded-2xl bg-card border border-border shadow-xl space-y-6">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {children}
      </div>
    </div>
  )
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="p-3 text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg text-center">
      {message}
    </div>
  )
}

function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
      <Input
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        maxLength={6}
        placeholder="123456"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        className="pl-9 tracking-[0.4em] text-center font-mono"
        required
      />
    </div>
  )
}

function SignOutButton() {
  return (
    <Button type="button" variant="ghost" className="w-full text-xs text-muted-foreground" onClick={() => supabase.auth.signOut()}>
      <LogOut className="size-3.5" />
      Cerrar sesión
    </Button>
  )
}

const WRONG_CODE = "El código no es correcto o ha caducado. Espera al siguiente y vuelve a intentarlo."

/** Pide el código de 6 dígitos de la app de autenticación. */
export function MfaChallenge({ onVerified }: { onVerified: () => void }) {
  const [code, setCode] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setBusy(true)
    try {
      const { data: factors, error: listError } = await supabase.auth.mfa.listFactors()
      if (listError) throw listError
      const factor = factors.totp[0]
      if (!factor) throw new Error("No hay ningún factor configurado.")
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code })
      if (verifyError) {
        setError(WRONG_CODE)
        setCode("")
        return
      }
      onVerified()
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se ha podido verificar el código.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Verificación en dos pasos" subtitle="Introduce el código de 6 dígitos de tu app de autenticación.">
      {error && <ErrorBox message={error} />}
      <form onSubmit={submit} className="space-y-4">
        <CodeInput value={code} onChange={setCode} />
        <Button type="submit" className="w-full font-medium" disabled={busy || code.length !== 6}>
          {busy ? "Comprobando..." : "Verificar"}
        </Button>
      </form>
      <SignOutButton />
    </Card>
  )
}

type Enrollment = { factorId: string; qrCode: string; secret: string }

/** Alta obligatoria del segundo paso (para la cuenta de administrador). */
export function MfaEnroll({ onVerified }: { onVerified: () => void }) {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null)
  const [code, setCode] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        // Borra intentos de alta anteriores que no se llegaron a completar.
        const { data: factors } = await supabase.auth.mfa.listFactors()
        for (const f of factors?.all ?? []) {
          if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id })
        }
        const { data, error } = await supabase.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: `ERP ${new Date().toISOString().slice(0, 16)}`,
        })
        if (error) throw error
        if (!cancelled) setEnrollment({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret })
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "No se ha podido preparar la verificación en dos pasos.")
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!enrollment) return
    setError("")
    setBusy(true)
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enrollment.factorId, code })
      if (error) {
        setError(WRONG_CODE)
        setCode("")
        return
      }
      onVerified()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title="Activa la verificación en dos pasos"
      subtitle="Tu cuenta de administrador la necesita para entrar. Solo tendrás que hacerlo una vez."
    >
      {error && <ErrorBox message={error} />}
      {!enrollment && !error && <p className="text-center text-sm text-muted-foreground">Preparando…</p>}
      {enrollment && (
        <form onSubmit={submit} className="space-y-5">
          <ol className="space-y-4 text-sm text-foreground">
            <li className="space-y-2">
              <p>
                <strong>1.</strong> Escanea este código con tu app de autenticación (Google Authenticator, Microsoft
                Authenticator, Bitwarden…).
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={enrollment.qrCode} alt="Código QR para la app de autenticación" className="mx-auto size-48 rounded-lg bg-white p-2" />
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer">¿No puedes escanearlo? Introduce la clave a mano</summary>
                <code className="mt-2 block break-all rounded bg-muted p-2 font-mono text-foreground">{enrollment.secret}</code>
              </details>
            </li>
            <li className="space-y-2">
              <p>
                <strong>2.</strong> Escribe el código de 6 dígitos que aparece en la app.
              </p>
              <CodeInput value={code} onChange={setCode} />
            </li>
          </ol>
          <Button type="submit" className="w-full font-medium" disabled={busy || code.length !== 6}>
            <ShieldCheck className="size-4" />
            {busy ? "Comprobando..." : "Activar"}
          </Button>
        </form>
      )}
      <SignOutButton />
    </Card>
  )
}
