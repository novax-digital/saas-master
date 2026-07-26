import { redirect } from "next/navigation";
import { getUserCount } from "@/lib/db";
import SetupForm from "@/components/SetupForm";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if ((await getUserCount()) > 0) redirect("/login");

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm">
        <h1 className="text-xl font-semibold text-ink">Ersteinrichtung</h1>
        <p className="mt-1 text-sm text-muted">
          Lege den einmaligen Admin-Account für dieses Dashboard an.
        </p>
        <div className="mt-6">
          <SetupForm requireToken={!!process.env.SETUP_TOKEN} />
        </div>
      </div>
    </main>
  );
}
