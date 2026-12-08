"use client"

import { useLayoutEffect, useRef, useState } from "react"
import { gsap } from "gsap"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { notify, confirmAction } from "@/components/feedback"
import { prefersReducedMotion } from "@/lib/motion"
import {
  createItem,
  deleteItem,
  STATUS_LABELS,
  TYPE_LABELS,
  updateItem,
  type Account,
  type AccountStatus,
  type AccountType,
  type Holder,
  type Line,
  type Overview,
  type PayCard,
  type Section,
} from "@/lib/accounts-api"

export type FormTarget =
  | { kind: "section"; item?: Section }
  | { kind: "account"; item?: Account; sectionId?: string }
  | { kind: "holder"; item?: Holder }
  | { kind: "line"; item?: Line }
  | { kind: "card"; item?: PayCard }

const label = "mb-1 block text-xs font-medium text-muted-foreground"
const select = "h-9 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground"
const TITLES = { section: "sección", account: "cuenta", holder: "titular", line: "línea", card: "medio de pago" } as const
const COLLECTION = { section: "sections", account: "items", holder: "holders", line: "lines", card: "cards" } as const

/** Campo secreto en un formulario: vacío = sin cambios; «Quitar» lo borra. */
function SecretInput({ id, labelText, exists, value, onChange, placeholder }: { id: string; labelText: string; exists: boolean; value: string | null | undefined; onChange: (v: string | null | undefined) => void; placeholder?: string }) {
  const removed = value === null
  return (
    <div>
      <label htmlFor={id} className={label}>{labelText}</label>
      <div className="flex gap-2">
        <Input
          id={id}
          type="text"
          autoComplete="off"
          spellCheck={false}
          value={removed ? "" : (value ?? "")}
          disabled={removed}
          placeholder={removed ? "Se quitará al guardar" : exists ? "•••••• (sin cambios)" : (placeholder ?? "")}
          onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value)}
        />
        {exists && (
          <Button type="button" variant="outline" size="sm" className="h-9 shrink-0" onClick={() => onChange(removed ? undefined : null)}>
            {removed ? "Deshacer" : "Quitar"}
          </Button>
        )}
      </div>
    </div>
  )
}

export function AccountFormDialog({ target, data, onClose, onSaved }: { target: FormTarget; data: Overview; onClose: () => void; onSaved: () => void }) {
  const boxRef = useRef<HTMLFormElement>(null)
  const [busy, setBusy] = useState(false)
  const item = target.item as Record<string, unknown> | undefined
  const [form, setForm] = useState<Record<string, string | null | undefined>>(() => {
    if (!item) {
      if (target.kind === "account") return { status: "ACTIVA", sectionId: target.sectionId ?? data.sections[0]?.id }
      if (target.kind === "section") return { type: "ENTRADAS" }
      return {}
    }
    const plain: Record<string, string | null | undefined> = {}
    for (const [k, v] of Object.entries(item)) if (typeof v === "string" || v === null) plain[k] = v as string | null
    if (typeof item.lastUsedAt === "string") plain.lastUsedAt = item.lastUsedAt.slice(0, 10)
    return plain
  })
  const set = (k: string) => (v: string | null | undefined) => setForm((f) => ({ ...f, [k]: v }))
  const input = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => set(k)(e.target.value)

  useLayoutEffect(() => {
    if (!prefersReducedMotion() && boxRef.current) gsap.fromTo(boxRef.current, { opacity: 0, y: -14, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.38, ease: "back.out(1.6)", clearProps: "transform" })
  }, [])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    // Solo se envían los campos con valor; los secretos «undefined» no se tocan.
    const payload: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(form)) {
      if (["id", "createdAt", "updatedAt", "hasPassword", "hasPin", "hasPuk", "hasNumber", "hasCvv"].includes(k)) continue
      if (v === undefined) continue
      payload[k] = typeof v === "string" ? v.trim() || null : v
    }
    if (target.kind === "card" && payload.last4 !== undefined && payload.number !== undefined) delete payload.last4
    try {
      if (item) await updateItem(COLLECTION[target.kind], String(item.id), payload)
      else await createItem(COLLECTION[target.kind], payload)
      notify(item ? "Cambios guardados." : "Guardado.", "success")
      onSaved()
    } catch (err) {
      notify(`No se ha guardado.\n${err instanceof Error ? err.message : ""}`, "error")
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!item) return
    const inSection = target.kind === "section" ? data.accounts.filter((a) => a.sectionId === item.id).length : 0
    const message =
      target.kind === "account"
        ? "Se borrará la cuenta con su contraseña."
        : target.kind === "section"
          ? inSection
            ? `Se borrará la sección «${String(item.name)}» y sus ${inSection} cuentas, con sus contraseñas. No se puede deshacer.`
            : `Se borrará la sección «${String(item.name)}», que no tiene cuentas.`
          : `Las cuentas vinculadas se quedarán sin ${TITLES[target.kind]}, pero no se borran.`
    if (!(await confirmAction({ title: `Borrar ${TITLES[target.kind]}`, message, confirmLabel: "Borrar", destructive: true }))) return
    try {
      await deleteItem(COLLECTION[target.kind], String(item.id))
      notify("Borrado.", "success")
      onSaved()
    } catch (err) {
      notify(`No se ha borrado.\n${err instanceof Error ? err.message : ""}`, "error")
    }
  }

  const holderSelect = (
    <div>
      <label htmlFor="f-holder" className={label}>Titular</label>
      <select id="f-holder" className={select} value={form.holderId ?? ""} onChange={(e) => set("holderId")(e.target.value || null)}>
        <option value="">Sin titular</option>
        {data.holders.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
      </select>
    </div>
  )

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form ref={boxRef} onSubmit={save} className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-[22px] border border-[var(--rim)] bg-popover p-6 shadow-[var(--shadow-pop)]">
        <h2 className="mb-4 text-lg font-bold">{item ? "Editar" : "Añadir"} {TITLES[target.kind]}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {target.kind === "section" && (
            <>
              <div>
                <label htmlFor="f-sname" className={label}>Nombre</label>
                <Input id="f-sname" required value={form.name ?? ""} onChange={input("name")} placeholder="Ticketmaster, Amazon, Vinted…" />
              </div>
              <div>
                <label htmlFor="f-stype" className={label}>Tipo</label>
                <select id="f-stype" className={select} value={form.type ?? "ENTRADAS"} onChange={input("type")}>
                  {(Object.keys(TYPE_LABELS) as AccountType[]).map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
                </select>
              </div>
            </>
          )}

          {target.kind === "account" && (
            <>
              <div className="sm:col-span-2">
                <label htmlFor="f-section" className={label}>Sección</label>
                <select id="f-section" required className={select} value={form.sectionId ?? ""} onChange={input("sectionId")}>
                  {!data.sections.length && <option value="">Crea primero una sección</option>}
                  {data.sections.map((s) => <option key={s.id} value={s.id}>{s.name} · {TYPE_LABELS[s.type]}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="f-email" className={label}>Correo</label>
                <Input id="f-email" required autoComplete="off" value={form.email ?? ""} onChange={input("email")} />
              </div>
              <div className="sm:col-span-2">
                <SecretInput id="f-password" labelText="Contraseña" exists={!!(target.item as Account | undefined)?.hasPassword} value={form.password} onChange={set("password")} />
              </div>
              <div>
                <label htmlFor="f-status" className={label}>Estado</label>
                <select id="f-status" className={select} value={form.status ?? "ACTIVA"} onChange={input("status")}>
                  {(Object.keys(STATUS_LABELS) as AccountStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="f-alias" className={label}>Alias (cuentas de venta)</label>
                <Input id="f-alias" value={form.alias ?? ""} onChange={input("alias")} placeholder="O, X…" />
              </div>
              {holderSelect}
              <div>
                <label htmlFor="f-line" className={label}>Línea / dispositivo</label>
                <select id="f-line" className={select} value={form.lineId ?? ""} onChange={(e) => set("lineId")(e.target.value || null)}>
                  <option value="">Sin línea</option>
                  {data.lines.map((l) => <option key={l.id} value={l.id}>{l.device}{l.phone ? ` · ${l.phone}` : ""}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="f-card" className={label}>Medio de pago</label>
                <select id="f-card" className={select} value={form.cardId ?? ""} onChange={(e) => set("cardId")(e.target.value || null)}>
                  <option value="">Sin medio de pago</option>
                  {data.cards.map((c) => <option key={c.id} value={c.id}>{c.bank}{c.last4 ? ` ···· ${c.last4}` : ""}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="f-last" className={label}>Último uso</label>
                <Input id="f-last" type="date" value={form.lastUsedAt ?? ""} onChange={input("lastUsedAt")} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="f-address" className={label}>Dirección</label>
                <Input id="f-address" value={form.address ?? ""} onChange={input("address")} />
              </div>
            </>
          )}

          {target.kind === "holder" && (
            <>
              <div className="sm:col-span-2">
                <label htmlFor="f-name" className={label}>Nombre y apellidos</label>
                <Input id="f-name" required value={form.name ?? ""} onChange={input("name")} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="f-rel" className={label}>Relación</label>
                <Input id="f-rel" value={form.relation ?? ""} onChange={input("relation")} placeholder="Tú, Familiar…" />
              </div>
            </>
          )}

          {target.kind === "line" && (
            <>
              <div>
                <label htmlFor="f-device" className={label}>Dispositivo</label>
                <Input id="f-device" required value={form.device ?? ""} onChange={input("device")} placeholder="iPhone X negro" />
              </div>
              <div>
                <label htmlFor="f-phone" className={label}>Número</label>
                <Input id="f-phone" inputMode="tel" value={form.phone ?? ""} onChange={input("phone")} />
              </div>
              <SecretInput id="f-pin" labelText="PIN" exists={!!(target.item as Line | undefined)?.hasPin} value={form.pin} onChange={set("pin")} />
              <SecretInput id="f-puk" labelText="PUK" exists={!!(target.item as Line | undefined)?.hasPuk} value={form.puk} onChange={set("puk")} />
              <div>
                <label htmlFor="f-op" className={label}>Operador</label>
                <Input id="f-op" value={form.operator ?? ""} onChange={input("operator")} />
              </div>
              {holderSelect}
            </>
          )}

          {target.kind === "card" && (
            <>
              <div>
                <label htmlFor="f-bank" className={label}>Banco</label>
                <Input id="f-bank" required value={form.bank ?? ""} onChange={input("bank")} placeholder="bunq, Wise…" />
              </div>
              {holderSelect}
              <div className="sm:col-span-2">
                <SecretInput id="f-number" labelText="Número de tarjeta" exists={!!(target.item as PayCard | undefined)?.hasNumber} value={form.number} onChange={set("number")} placeholder="0000 0000 0000 0000" />
              </div>
              <div>
                <label htmlFor="f-exp" className={label}>Caducidad (MM/AA)</label>
                <Input id="f-exp" value={form.expiry ?? ""} onChange={input("expiry")} placeholder="08/27" />
              </div>
              <SecretInput id="f-cvv" labelText="CVV" exists={!!(target.item as PayCard | undefined)?.hasCvv} value={form.cvv} onChange={set("cvv")} />
            </>
          )}

          {target.kind !== "section" && <div className="sm:col-span-2">
            <label htmlFor="f-notes" className={label}>Notas</label>
            <textarea id="f-notes" rows={2} className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm" value={form.notes ?? ""} onChange={input("notes")} />
          </div>}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          {item && (
            <Button type="button" variant="destructive" onClick={remove} disabled={busy}>Borrar</Button>
          )}
          <span className="flex-1" />
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</Button>
        </div>
      </form>
    </div>
  )
}
