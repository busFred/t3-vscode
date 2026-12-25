import type { Browser } from "playwright-core";
export function launchBrowser(options?: { readonly environment?: NodeJS.ProcessEnv; readonly args?: ReadonlyArray<string>; readonly executablePath?: string }): Promise<Browser>;
