import { REGISTRY } from "./registry";
import "./registry-more";
import type { ScreenConfig } from "./types";

export { REGISTRY };
export * from "./types";

export function getScreen(id: number): ScreenConfig | undefined {
  return REGISTRY[id];
}
