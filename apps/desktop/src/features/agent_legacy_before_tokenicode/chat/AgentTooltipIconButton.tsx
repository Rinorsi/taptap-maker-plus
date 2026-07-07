import { forwardRef, type ComponentPropsWithRef } from "react";
import { Button } from "../../../components/ui/Button";
import { cn } from "../../../lib/utils";

export type AgentTooltipIconButtonProps = ComponentPropsWithRef<typeof Button> & {
  tooltip: string;
};

export const AgentTooltipIconButton = forwardRef<HTMLButtonElement, AgentTooltipIconButtonProps>(
  ({ children, tooltip, className, ...rest }, ref) => (
    <Button
      variant="ghost"
      size="icon"
      {...rest}
      className={cn("h-7 w-7 rounded-pill p-1 active:scale-95", className)}
      ref={ref}
      title={tooltip}
      aria-label={rest["aria-label"] ?? tooltip}
    >
      {children}
      <span className="sr-only">{tooltip}</span>
    </Button>
  )
);

AgentTooltipIconButton.displayName = "AgentTooltipIconButton";
