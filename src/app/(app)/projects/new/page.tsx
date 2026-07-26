import { requireUser } from "@/lib/auth";
import ProjectForm from "@/components/ProjectForm";

export default async function NewProjectPage() {
  await requireUser();

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="text-xl font-semibold text-ink">Projekt hinzufügen</h1>

      <div className="card">
        <ProjectForm />
      </div>

      <div className="card space-y-2 text-sm text-ink-2">
        <h2 className="text-sm font-semibold text-ink">Empfehlung: Restricted Key</h2>
        <p>
          Lege im{" "}
          <a
            href="https://dashboard.stripe.com/apikeys"
            target="_blank"
            rel="noopener noreferrer"
            className="text-ink-2 underline hover:text-ink"
          >
            Stripe-Dashboard
          </a>{" "}
          einen Restricted Key mit Nur-Lese-Rechten an: Charges, Customers, Subscriptions,
          Events und Balance. Das genügt für alle Funktionen dieses Dashboards.
        </p>
        <p className="text-muted">
          Der Key wird verschlüsselt gespeichert und nie im Browser angezeigt.
        </p>
      </div>
    </div>
  );
}
