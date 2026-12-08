import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export function ModulePlaceholder({ title, description, sections }: {
  title: string
  description: string
  sections: { title: string; description: string }[]
}) {
  return (
    <div className="space-y-6">
      <header className="pr-12">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </header>
      <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
        En preparación para enero de 2027. Este apartado todavía no registra datos.
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {sections.map(section => (
          <Card key={section.title}>
            <CardHeader><CardTitle className="text-base">{section.title}</CardTitle></CardHeader>
            <CardContent className="text-sm text-muted-foreground">{section.description}</CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
