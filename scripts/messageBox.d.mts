import type { Browser, Locator, Page } from "playwright-core";

export declare const message: string;
export declare const emptied: string;
export declare function withMessageBox(browser: Browser): Browser;
export declare function removeLabel(page: Page, label: Locator): Promise<void>;
export declare function removePicture(page: Page, name: string): Promise<void>;
