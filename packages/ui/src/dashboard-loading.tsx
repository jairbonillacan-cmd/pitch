import React from "react";
import { LaunchScreen } from "./launch-screen";

export function DashboardLoading({ confirmed = false }: { confirmed?: boolean }): React.JSX.Element {
  return <LaunchScreen variant="full" confirmed={confirmed} />;
}
