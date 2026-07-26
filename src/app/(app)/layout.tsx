import Link from "next/link";
import { requireUser } from "@/lib/auth";
import LogoutButton from "@/components/LogoutButton";
import AutoRefresh from "@/components/AutoRefresh";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser();

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-border-soft bg-surface">
        {/* Mobil zweizeilig (Wortmarke + Buttons / Nav), ab sm einzeilig */}
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 px-4 py-2 sm:h-14 sm:flex-nowrap sm:gap-x-6 sm:px-6 sm:py-0">
          <Link href="/" className="shrink-0 whitespace-nowrap font-semibold text-ink">
            SaaS Master
          </Link>
          <nav className="order-last flex w-full items-center gap-5 text-sm sm:order-none sm:w-auto sm:gap-4">
            <Link href="/" className="whitespace-nowrap py-2.5 text-ink-2 hover:text-ink sm:py-0">
              Dashboard
            </Link>
            <Link
              href="/settings"
              className="whitespace-nowrap py-2.5 text-ink-2 hover:text-ink sm:py-0"
            >
              Einstellungen
            </Link>
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <Link href="/projects/new" className="btn btn-primary whitespace-nowrap px-3 sm:px-4">
              + Projekt
            </Link>
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      <AutoRefresh />
    </div>
  );
}
