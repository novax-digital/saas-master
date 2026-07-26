import Link from "next/link";
import { requireUser } from "@/lib/auth";
import LogoutButton from "@/components/LogoutButton";
import AutoRefresh from "@/components/AutoRefresh";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser();

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-border-soft bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-6">
          <Link href="/" className="font-semibold text-ink">
            SaaS Master
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/" className="text-ink-2 hover:text-ink">
              Dashboard
            </Link>
            <Link href="/settings" className="text-ink-2 hover:text-ink">
              Einstellungen
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/projects/new" className="btn btn-primary">
              + Projekt
            </Link>
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
      <AutoRefresh />
    </div>
  );
}
