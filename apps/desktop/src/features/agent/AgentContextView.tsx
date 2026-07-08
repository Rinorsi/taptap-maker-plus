import type { AgentPageState, ProjectSummary } from "../../api";
import { TokenicodeAgentPage } from "./TokenicodeAgentPage";

type Props = {
  project?: ProjectSummary;
  projects?: ProjectSummary[];
  page: AgentPageState;
  theme: "light" | "dark";
  onExit: () => void;
};

export function AgentContextView(props: Props) {
  return <TokenicodeAgentPage {...props} />;
}
