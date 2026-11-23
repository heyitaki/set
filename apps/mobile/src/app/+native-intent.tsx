import { linkPath } from "../links";

/** expo-router hook for every incoming URL, cold start and warm. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return linkPath(path);
}
