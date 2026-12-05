import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function ModuleRoadmapPlaceholder({
  title,
  deliverable,
  description,
}: {
  title: string;
  deliverable: string;
  description: string;
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-xl">{title}</CardTitle>
            <Badge variant="secondary">{deliverable}</Badge>
          </div>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          O schema SQL, as políticas de isolamento RLS e os buckets privados deste módulo já estão
          provisionados em <code className="rounded bg-slate-100 px-1.5 py-0.5">supabase/migrations/</code>.
          As telas e fluxos completos entram no próximo entregável incremental.
        </CardContent>
      </Card>
    </div>
  );
}
