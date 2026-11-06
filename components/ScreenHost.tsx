"use client";

import { getScreen } from "@/lib/screens";
import SetupScreen from "./screens/SetupScreen";
import ReportScreen from "./screens/ReportScreen";
import ChartScreen from "./screens/ChartScreen";
import CustomScreen from "./screens/custom";

type Props = {
  menuId: number;
  onStatus?: (text: string) => void;
  onOpen?: (menuId: number, title: string) => void;
  onExit?: () => void;
};

export default function ScreenHost({ menuId, onStatus, onOpen, onExit }: Props) {
  const config = getScreen(menuId);
  if (!config) {
    return (
      <div className="p-5 text-[12px]" style={{ color: "#5a6a78" }}>
        This module is not implemented yet.
      </div>
    );
  }
  switch (config.kind) {
    case "setup":
      return <SetupScreen config={config} onStatus={onStatus} />;
    case "report":
      return <ReportScreen config={config} onStatus={onStatus} />;
    case "chart":
      return <ChartScreen config={config} onStatus={onStatus} />;
    case "custom":
      return (
        <CustomScreen
          componentKey={config.componentKey}
          onStatus={onStatus}
          onOpen={onOpen}
          onExit={onExit}
        />
      );
  }
}
