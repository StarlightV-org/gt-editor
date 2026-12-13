import { AlertCircleIcon } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

export function EditorNotices({ error, warnings = [] }: { error: string; warnings?: string[] }) {
  if (!error && warnings.length === 0) return null
  return (
    <div className="px-4 pt-3">
      <Alert variant={error ? "destructive" : "default"}>
        <AlertCircleIcon />
        <AlertTitle>{error ? "Editor needs attention" : "Extraction notices"}</AlertTitle>
        <AlertDescription className="whitespace-pre-wrap">{error || warnings.join("\n")}</AlertDescription>
      </Alert>
    </div>
  )
}
