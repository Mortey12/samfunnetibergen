import { cn } from "@/lib/utils"

const surface = "rounded-base bg-card shadow-shadow"

// The board is checked against Personal on every request, so it cannot be
// prerendered. This lets navigation between weeks commit at once.
export default function SkiftlistaLoading() {
  return (
    <div
      aria-busy="true"
      className="flex w-full animate-pulse flex-col gap-10 pb-12"
      role="status"
    >
      <div className="flex flex-col gap-4 pt-8">
        <div className="h-10 w-72 rounded-base bg-foreground/10" />
        <div className="h-14 w-full max-w-md rounded-base bg-foreground/10" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className={cn(surface, "h-[28rem]")} />
        <div className={cn(surface, "h-[28rem]")} />
      </div>
    </div>
  )
}
