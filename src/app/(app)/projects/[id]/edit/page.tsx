import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getProject } from "@/lib/db";
import ProjectForm from "@/components/ProjectForm";

export default async function EditProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireUser();

  const { id } = await params;
  const projectId = Number(id);
  const project = Number.isFinite(projectId) ? await getProject(projectId) : undefined;
  if (!project) notFound();

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="text-xl font-semibold text-ink">Projekt bearbeiten</h1>

      <div className="card">
        <ProjectForm
          projectId={project.id}
          initialName={project.name}
          initialIcon={project.icon}
        />
      </div>
    </div>
  );
}
