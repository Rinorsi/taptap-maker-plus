import type { ReactNode } from "react";
import { AppShell } from "./upstream/components/layout/AppShell";

export type TokenicodeAppShellProps = {
  sidebar: ReactNode;
  main: ReactNode;
  secondary?: ReactNode;
};

export function TokenicodeAppShell(props: TokenicodeAppShellProps) {
  return <AppShell {...props} />;
}
