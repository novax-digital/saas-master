import { redirect } from "next/navigation";
import { getUserCount } from "@/lib/db";
import { getSessionUserId } from "@/lib/auth";
import LoginForm from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if ((await getUserCount()) === 0) redirect("/setup");
  if ((await getSessionUserId()) != null) redirect("/");

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm">
        <h1 className="text-xl font-semibold text-ink">SaaS Master</h1>
        <p className="mt-1 text-sm text-muted">Melde dich an</p>
        <div className="mt-6">
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
