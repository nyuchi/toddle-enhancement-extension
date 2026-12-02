import type { Plugin } from "vite";

/** React DOM's source, with its two innerHTML writes taken out. */
export function stripInnerHtml(code: string): string;
/** The Vite plugin that applies stripInnerHtml to React DOM. */
export function noInnerHtml(): Plugin;
