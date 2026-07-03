import type { ProjectSummary } from "../../../api";
import { AgentRuntimeSettingsCard } from "./AgentRuntimeSettingsCard";

export function ModelIntegrationSettingsSection({ project }: { project?: ProjectSummary }) {
  return (
    <div id="settings-model-integration" className="scroll-mt-12 flex flex-col gap-6">
      <AgentRuntimeSettingsCard project={project} />
    </div>
  );
}
