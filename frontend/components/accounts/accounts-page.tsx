"use client"

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { FileUp, FolderPlus, Pencil, Plus, Search, Star, Trash2 } from "lucide-react"
import { gsap } from "gsap"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { LoadError } from "@/components/load-error"
import { useUserRole } from "@/components/auth-guard"
import { notify, confirmAction } from "@/components/feedback"
import { cn } from "@/lib/utils"
import { prefersReducedMotion } from "@/lib/motion"
import { peek, sameData } from "@/lib/memory-cache"
import { useRememberedView } from "@/lib/use-remembered-view"
import { AccountsImporter, readAccountsWorkbook, type ImportPayload } from "@/lib/accounts-import"
import { ACCOUNTS_KEY, deleteItem, updateItem, fetchOverview, importAccounts, STATUS_LABELS, TYPE_LABELS, type Account, type AccountType, type Overview, type Section } from "@/lib/accounts-api"
import { CopyField, SecretFieldView } from "@/components/accounts/copy-field"
import { AccountFormDialog, type FormTarget } from "@/components/accounts/account-forms"

type View = "cuentas" | "titulares" | "lineas" | "pagos"
const STATUS_TONE: Record<Account["status"], string> = {
  ACTIVA: "border-emerald-400/30 bg-emerald-400/10 text-emerald-400",
  VERIFICAR: "border-amber-400/30 bg-amber-400/10 text-amber-400",
  BLOQUEADA: "border-red-400/35 bg-red-400/10 text-red-400",
  REPOSO: "border-slate-300/25 bg-slate-300/5 text-slate-300",
}
const COLORS = ["#3fc1bd", "#7dd3fc", "#c4b5fd", "#fdba74", "#f0abfc", "#86efac", "#fbbf24", "#f87171"]
const colorOf = (s: string) => COLORS[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length]
const dateEs = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—")

/** Caduca en menos de 90 días (MM/AA). */
function expiresSoon(expiry: string | null) {
  const m = /^(\d{2})\/(\d{2})$/.exec(expiry ?? "")
  if (!m) return false
  const end = new Date(2000 + Number(m[2]), Number(m[1]), 0)
  return (end.getTime() - Date.now()) / 864e5 < 90
}

export function AccountsPage() {
  const role = useUserRole()
  const [data, setData] = useState<Overview | null>(() => peek(ACCOUNTS_KEY))
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<View>("cuentas")
  const [type, setType] = useState<"Todas" | AccountType>("Todas")
  const [holder, setHolder] = useState("Todos")
  const [query, setQuery] = useState("")
  const [form, setForm] = useState<FormTarget | null>(null)
  const [importing, setImporting] = useState<ImportPayload | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const animated = useRef(data !== null) // lo recordado aparece ya puesto, sin entrada
  const { waiting, settle } = useRememberedView(data !== null)
  const lastLoad = useRef(0)
  const loading = useRef(false)

  const load = useCallback(() => {
    const n = ++lastLoad.current // solo cuenta la última petición
    loading.current = true
    fetchOverview()
      .then((d) => {
        if (n !== lastLoad.current) return
        loading.current = false
        setData((v) => (sameData(v, d) ? v : d))
        setError(null)
        settle()
      })
      .catch((err: unknown) => {
        if (n !== lastLoad.current) return
        loading.current = false
        if (settle()) setData(null) // sin datos actuales no se queda lo recordado
        setError(err instanceof Error ? err.message : "No se han podido cargar las cuentas.")
      })
  }, [settle])
  useEffect(() => {
    if (role === "admin") load()
  }, [role, load])

  // Las tarjetas y grupos entran escalonados solo al cargar por primera vez.
  useLayoutEffect(() => {
    if (animated.current || !data || !listRef.current || prefersReducedMotion()) return
    animated.current = true
    gsap.from(listRef.current.querySelectorAll("[data-anim]"), { opacity: 0, y: 10, duration: 0.45, stagger: 0.04, ease: "power3.out", clearProps: "transform,opacity" })
  }, [data])

  const holderById = useMemo(() => new Map((data?.holders ?? []).map((h) => [h.id, h])), [data])
  const lineById = useMemo(() => new Map((data?.lines ?? []).map((l) => [l.id, l])), [data])
  const cardById = useMemo(() => new Map((data?.cards ?? []).map((c) => [c.id, c])), [data])
  const sectionById = useMemo(() => new Map((data?.sections ?? []).map((s) => [s.id, s])), [data])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (data?.accounts ?? []).filter(
      (a) =>
        (holder === "Todos" || a.holderId === holder) &&
        (!q || [sectionById.get(a.sectionId)?.name, a.email, a.alias, holderById.get(a.holderId ?? "")?.name].some((v) => v?.toLowerCase().includes(q))),
    )
  }, [data, holder, query, holderById, sectionById])

  // Una tarjeta por sección, también las vacías (salvo que haya filtros activos).
  const groups = useMemo(() => {
    const filtering = holder !== "Todos" || query.trim() !== ""
    return (data?.sections ?? [])
      .filter((s) => type === "Todas" || s.type === type)
      .map((s) => [s, filtered.filter((a) => a.sectionId === s.id)] as [Section, Account[]])
      .filter(([, list]) => list.length || !filtering)
      .sort((a, b) => b[1].length - a[1].length || a[0].name.localeCompare(b[0].name))
  }, [data, filtered, type, holder, query])

  if (role !== "admin") {
    return <div className="glass rounded-[20px] p-6 text-sm text-muted-foreground">Este apartado solo está disponible para el administrador.</div>
  }

  // «Buena cola»: se marca al instante y, si falla el servidor, se deshace.
  const toggleGoodQueue = async (account: Account) => {
    const next = !account.goodQueue
    const patch = (value: boolean) =>
      setData((d) => (d ? { ...d, accounts: d.accounts.map((a) => (a.id === account.id ? { ...a, goodQueue: value } : a)) } : d))
    // Una carga pedida antes de marcar traería el valor viejo: se descarta y se repite al acabar.
    const interrupted = loading.current
    lastLoad.current++
    patch(next)
    try {
      await updateItem("items", account.id, { goodQueue: next })
    } catch (err) {
      patch(!next)
      notify(`No se ha guardado.\n${err instanceof Error ? err.message : ""}`, "error")
    }
    if (interrupted) load()
  }

  const removeSection = async (section: Section, count: number) => {
    const message = count
      ? `Se borrará la sección «${section.name}» y sus ${count} cuentas, con sus contraseñas. No se puede deshacer.`
      : `Se borrará la sección «${section.name}», que no tiene cuentas.`
    if (!(await confirmAction({ title: "Borrar sección", message, confirmLabel: "Borrar", destructive: true }))) return
    try {
      await deleteItem("sections", section.id)
      notify(`Sección «${section.name}» borrada.`, "success")
      load()
    } catch (err) {
      notify(`No se ha borrado.\n${err instanceof Error ? err.message : ""}`, "error")
    }
  }

  const pickFiles = async (files: FileList | null) => {
    if (!files?.length) return
    const importer = new AccountsImporter()
    const used: string[] = []
    try {
      for (const f of Array.from(files)) used.push(...(await readAccountsWorkbook(importer, await f.arrayBuffer())).map((s) => `${f.name} › ${s}`))
    } catch (err) {
      notify(`No se ha podido leer el archivo.\n${err instanceof Error ? err.message : ""}`, "error")
      return
    }
    if (!used.length) {
      notify("No he encontrado ninguna hoja llamada «Cuentas».", "error")
      return
    }
    setImporting(importer.result())
  }

  const confirmImport = async () => {
    if (!importing || !data) return
    if (data.accounts.length && !(await confirmAction({ title: "Ya tienes cuentas", message: `Ya hay ${data.accounts.length} cuentas guardadas. La importación las añade de nuevo (no las sustituye), así que podrían quedar duplicadas.`, confirmLabel: "Importar igualmente" }))) return
    try {
      const r = await importAccounts(importing)
      notify(`Importadas ${r.accounts} cuentas (${r.sections} secciones nuevas), ${r.holders} titulares, ${r.lines} líneas y ${r.cards} medios de pago.`, "success")
      setImporting(null)
      load()
    } catch (err) {
      notify(`No se ha importado nada.\n${err instanceof Error ? err.message : ""}`, "error")
    }
  }

  const accounts = data?.accounts ?? []
  const kpis = [
    { label: "Cuentas activas", value: accounts.filter((a) => a.status === "ACTIVA").length, sub: `de ${accounts.length} cuentas`, hero: true },
    { label: "Para revisar", value: accounts.filter((a) => a.status === "VERIFICAR" || a.status === "BLOQUEADA").length, sub: "Por verificar o bloqueadas" },
    { label: "Tarjetas que caducan", value: (data?.cards ?? []).filter((c) => expiresSoon(c.expiry)).length, sub: "En menos de 90 días" },
    { label: "Titulares", value: data?.holders.length ?? 0, sub: "Personas con cuentas" },
  ]
  const tabs: [View, string, number][] = [
    ["cuentas", "Cuentas", accounts.length],
    ["titulares", "Titulares", data?.holders.length ?? 0],
    ["lineas", "Líneas", data?.lines.length ?? 0],
    ["pagos", "Medios de pago", data?.cards.length ?? 0],
  ]
  const avatar = (name: string) => (
    <span className="grid size-6 shrink-0 place-items-center rounded-full text-[10px] font-bold text-[#0b1a20]" style={{ background: colorOf(name) }}>{name[0]}</span>
  )
  const newTarget: FormTarget = view === "titulares" ? { kind: "holder" } : view === "lineas" ? { kind: "line" } : view === "pagos" ? { kind: "card" } : { kind: "account" }
  const th = "px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap"
  const td = "px-4 py-2.5 whitespace-nowrap"

  return (
    <div inert={waiting} className="flex flex-col gap-5">
      {error && <LoadError message={error} onRetry={load} />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Cuentas</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Entradas, Amazon, raffles y venta, con todos sus datos y un botón de copiar en cada uno. Los datos sensibles se guardan cifrados.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-border px-4 text-sm font-medium hover:bg-accent">
            <FileUp className="size-4" /> Importar de Excel
            <input type="file" accept=".xlsx" multiple className="sr-only" onChange={(e) => { void pickFiles(e.target.files); e.target.value = "" }} />
          </label>
          {view === "cuentas" && (
            <Button variant="outline" onClick={() => setForm({ kind: "section" })} className="h-9 gap-2 rounded-full">
              <FolderPlus className="size-4" /> Añadir sección
            </Button>
          )}
          <Button onClick={() => setForm(newTarget)} disabled={view === "cuentas" && !data?.sections.length} title={view === "cuentas" && !data?.sections.length ? "Crea primero una sección" : undefined} className="h-9 gap-2 rounded-full">
            <Plus className="size-4" /> Añadir {view === "titulares" ? "titular" : view === "lineas" ? "línea" : view === "pagos" ? "medio de pago" : "cuenta"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className={cn("glass grid gap-1.5 rounded-[20px] px-5 py-4", k.hero && "border-transparent bg-linear-to-br from-[oklch(0.76_0.11_190)] to-[oklch(0.62_0.1_195)] text-primary-foreground")}>
            <span className={cn("text-[11px] font-semibold uppercase tracking-wider", k.hero ? "text-primary-foreground/75" : "text-muted-foreground")}>{k.label}</span>
            <span className="font-display text-2xl font-extrabold tabular-nums">{k.value}</span>
            <span className={cn("text-xs", k.hero ? "text-primary-foreground/75" : "text-muted-foreground")}>{k.sub}</span>
          </div>
        ))}
      </div>

      <div role="tablist" aria-label="Vistas de Cuentas" className="glass inline-flex flex-wrap gap-0.5 self-start rounded-full p-1">
        {tabs.map(([v, labelText, n]) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} className={cn("inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-colors", view === v ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}>
            {labelText} <span className="text-[11px] opacity-70">{n}</span>
          </button>
        ))}
      </div>

      <div ref={listRef} className="flex flex-col gap-3">
        {!data && !error && <p className="text-sm text-muted-foreground">Cargando…</p>}

        {data && view === "cuentas" && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
                <Search className="absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por plataforma, titular o correo" className="glass h-9 rounded-full pl-9" />
              </div>
              <select aria-label="Tipo" value={type} onChange={(e) => setType(e.target.value as typeof type)} className="glass h-9 rounded-full px-3 text-sm">
                <option value="Todas">Todos los tipos</option>
                {(Object.keys(TYPE_LABELS) as AccountType[]).map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
              </select>
              <select aria-label="Titular" value={holder} onChange={(e) => setHolder(e.target.value)} className="glass h-9 rounded-full px-3 text-sm">
                <option value="Todos">Todos los titulares</option>
                {data.holders.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </select>
            </div>

            {groups.length === 0 && (
              <div className="glass rounded-[20px] p-8 text-center text-sm text-muted-foreground">
                {data.sections.length ? "Ninguna cuenta coincide con los filtros." : "Todavía no hay secciones. Impórtalas de tus Excel o crea la primera con «Añadir sección»."}
              </div>
            )}

            {groups.map(([section, list]) => (
              <section key={section.id} data-anim className="glass overflow-hidden rounded-[20px]">
                <header className="flex items-center gap-2.5 border-b border-border bg-white/[0.02] px-4 py-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg text-[10px] font-extrabold text-[#0b1a20]" style={{ background: colorOf(section.name) }}>{section.name.slice(0, 2).toUpperCase()}</span>
                  <h2 className="truncate text-sm font-bold">{section.name}</h2>
                  <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{TYPE_LABELS[section.type]}</span>
                  <span className="hidden text-xs text-muted-foreground sm:inline">{list.length} {list.length === 1 ? "cuenta" : "cuentas"}</span>
                  <span className="ml-auto flex shrink-0 items-center gap-1">
                    <button type="button" aria-label={`Editar la sección ${section.name}`} title="Editar sección" onClick={() => setForm({ kind: "section", item: section })} className="inline-grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"><Pencil className="size-4" /></button>
                    <button type="button" aria-label={`Borrar la sección ${section.name}`} title="Borrar sección" onClick={() => void removeSection(section, data.accounts.filter((a) => a.sectionId === section.id).length)} className="inline-grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-red-500/10 hover:text-red-400"><Trash2 className="size-4" /></button>
                  </span>
                </header>
                {list.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 text-sm text-muted-foreground">
                    Esta sección aún no tiene cuentas.
                    <Button size="sm" variant="outline" className="rounded-full" onClick={() => setForm({ kind: "account", sectionId: section.id })}><Plus className="size-3.5" /> Añadir cuenta aquí</Button>
                  </div>
                ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1100px] text-[13px]">
                    <thead>
                      <tr className="border-b border-border">
                        <th className={th}>Correo</th><th className={th}>Contraseña</th><th className={th}>Titular</th><th className={th}>Línea / dispositivo</th><th className={th}>Medio de pago</th><th className={th}>Estado</th><th className={th}>Último uso</th><th className={th} />
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((a) => {
                        const ticketmaster = /ticketmaster/i.test(section.name)
                        const h = a.holderId ? holderById.get(a.holderId) : undefined
                        const l = a.lineId ? lineById.get(a.lineId) : undefined
                        const c = a.cardId ? cardById.get(a.cardId) : undefined
                        return (
                          <tr key={a.id} className="border-b border-border last:border-0 hover:bg-white/[0.03]">
                            <td className={td}>
                              <span className="inline-flex items-center gap-1.5">
                                <CopyField value={a.email} label="correo" />
                                {ticketmaster && (
                                  <button
                                    type="button"
                                    aria-pressed={a.goodQueue}
                                    aria-label={a.goodQueue ? "Buena cola últimamente: quitar marca" : "Marcar como buena cola últimamente"}
                                    title={a.goodQueue ? "Buena cola últimamente" : "Marcar como buena cola"}
                                    onClick={() => void toggleGoodQueue(a)}
                                    className={cn(
                                      "inline-grid size-7 place-items-center rounded-lg transition-colors hover:bg-accent",
                                      a.goodQueue ? "text-yellow-400" : "text-muted-foreground/60 hover:text-muted-foreground",
                                    )}
                                  >
                                    <Star className={cn("size-4", a.goodQueue && "fill-current")} aria-hidden="true" />
                                  </button>
                                )}
                                {a.alias && <span className="rounded-full border border-border px-1.5 text-[10px] font-bold">{a.alias}</span>}
                              </span>
                            </td>
                            <td className={td}><SecretFieldView kind="account" id={a.id} field="password" has={a.hasPassword} label="contraseña" /></td>
                            <td className={td}>{h ? <span className="inline-flex items-center gap-2">{avatar(h.name)}{h.name}</span> : <span className="text-muted-foreground">—</span>}</td>
                            <td className={td}>{l ? <span>{l.device}{l.phone && <span className="text-muted-foreground"> · <CopyField value={l.phone} label="teléfono" mono /></span>}</span> : <span className="text-muted-foreground">—</span>}</td>
                            <td className={td}>{c ? <span>{c.bank} <span className="text-muted-foreground tabular-nums">···· {c.last4}</span>{expiresSoon(c.expiry) && <span className="ml-1 text-amber-400">⚠ {c.expiry}</span>}</span> : <span className="text-muted-foreground">—</span>}</td>
                            <td className={td}><span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold", STATUS_TONE[a.status])}><span className="size-1.5 rounded-full bg-current" />{STATUS_LABELS[a.status]}</span></td>
                            <td className={cn(td, "tabular-nums text-muted-foreground")}>{dateEs(a.lastUsedAt)}</td>
                            <td className={cn(td, "text-right")}>
                              <button type="button" aria-label="Editar cuenta" onClick={() => setForm({ kind: "account", item: a })} className="inline-grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"><Pencil className="size-4" /></button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                )}
              </section>
            ))}
          </>
        )}

        {data && view !== "cuentas" && (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {view === "titulares" && data.holders.map((h) => {
              const own = accounts.filter((a) => a.holderId === h.id)
              const byType = own.reduce<Record<string, number>>((m, a) => {
                const t = TYPE_LABELS[sectionById.get(a.sectionId)?.type ?? "OTRA"]
                m[t] = (m[t] ?? 0) + 1
                return m
              }, {})
              return (
                <Card key={h.id} title={<>{avatar(h.name)}{h.name}{h.relation && <Tag>{h.relation}</Tag>}</>} onEdit={() => setForm({ kind: "holder", item: h })}>
                  <Row k="Cuentas" v={own.length} />
                  {Object.entries(byType).map(([t, n]) => <Row key={t} k={t} v={n} />)}
                  <Row k="Líneas" v={data.lines.filter((l) => l.holderId === h.id).length} />
                  <Row k="Medios de pago" v={data.cards.filter((c) => c.holderId === h.id).length} />
                </Card>
              )
            })}
            {view === "lineas" && data.lines.map((l) => (
              <Card key={l.id} title={l.device} onEdit={() => setForm({ kind: "line", item: l })}>
                <Row k="Número" v={<CopyField value={l.phone} label="teléfono" mono />} />
                <Row k="PIN" v={<SecretFieldView kind="line" id={l.id} field="pin" has={l.hasPin} label="PIN" />} />
                <Row k="PUK" v={<SecretFieldView kind="line" id={l.id} field="puk" has={l.hasPuk} label="PUK" />} />
                <Row k="Operador" v={l.operator ?? "—"} />
                <Row k="Titular" v={l.holderId ? (holderById.get(l.holderId)?.name ?? "—") : "—"} />
                <Row k="Cuentas vinculadas" v={accounts.filter((a) => a.lineId === l.id).length} />
                {l.notes && <p className="text-xs text-muted-foreground">{l.notes}</p>}
              </Card>
            ))}
            {view === "pagos" && data.cards.map((c) => (
              <Card key={c.id} title={<>{c.bank} <span className="text-sm font-semibold text-muted-foreground tabular-nums">···· {c.last4}</span></>} onEdit={() => setForm({ kind: "card", item: c })}>
                <Row k="Número" v={<SecretFieldView kind="card" id={c.id} field="number" has={c.hasNumber} label="número de tarjeta" />} />
                <Row k="Caduca" v={<span className={cn(expiresSoon(c.expiry) && "text-amber-400")}><CopyField value={c.expiry} label="caducidad" mono /></span>} />
                <Row k="CVV" v={<SecretFieldView kind="card" id={c.id} field="cvv" has={c.hasCvv} label="CVV" />} />
                <Row k="Titular" v={c.holderId ? (holderById.get(c.holderId)?.name ?? "—") : "—"} />
                <Row k="Cuentas que la usan" v={accounts.filter((a) => a.cardId === c.id).length} />
              </Card>
            ))}
          </div>
        )}
      </div>

      {form && data && <AccountFormDialog target={form} data={data} onClose={() => setForm(null)} onSaved={() => { setForm(null); load() }} />}

      {importing && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-[22px] border border-[var(--rim)] bg-popover p-6 shadow-[var(--shadow-pop)]">
            <h2 className="text-lg font-bold">Importar cuentas</h2>
            <p className="mt-2 text-sm text-muted-foreground">Esto es lo que he encontrado en tus hojas «Cuentas». Las contraseñas, tarjetas, CVV, PIN y PUK se guardarán cifrados. IP y proxies no se importan.</p>
            <ul className="mt-4 grid gap-1.5 text-sm">
              <li className="flex justify-between"><span>Cuentas</span><b className="tabular-nums">{importing.accounts.length}</b></li>
              {(Object.keys(TYPE_LABELS) as AccountType[]).map((t) => { const n = importing.accounts.filter((a) => a.type === t).length; return n ? <li key={t} className="flex justify-between pl-4 text-muted-foreground"><span>{TYPE_LABELS[t]}</span><span className="tabular-nums">{n}</span></li> : null })}
              <li className="flex justify-between"><span>Titulares</span><b className="tabular-nums">{importing.holders.length}</b></li>
              <li className="flex justify-between"><span>Líneas y dispositivos</span><b className="tabular-nums">{importing.lines.length}</b></li>
              <li className="flex justify-between"><span>Medios de pago</span><b className="tabular-nums">{importing.cards.length}</b></li>
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">Después podrás revisar y corregir cualquier dato desde su ficha.</p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setImporting(null)}>Cancelar</Button>
              <Button onClick={confirmImport}>Importar</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Card({ title, onEdit, children }: { title: React.ReactNode; onEdit: () => void; children: React.ReactNode }) {
  return (
    <section data-anim className="glass grid content-start gap-2.5 rounded-[20px] px-5 py-4">
      <header className="flex items-center gap-2.5">
        <h2 className="flex min-w-0 flex-1 items-center gap-2 text-base font-extrabold">{title}</h2>
        <button type="button" aria-label="Editar" onClick={onEdit} className="inline-grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"><Pencil className="size-4" /></button>
      </header>
      <dl className="grid gap-1.5 text-[13px]">{children}</dl>
    </section>
  )
}
function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="flex min-w-0 justify-end tabular-nums">{v}</dd>
    </div>
  )
}
function Tag({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-bold text-muted-foreground">{children}</span>
}
