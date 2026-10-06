/**
 * The extension's pages follow the system's light or dark setting. Mzizi's
 * tokens switch on data-theme="dark" (or .dark), not on the media query, so
 * this sets the attribute on <html> and keeps it in step.
 */
export function followSystemTheme(
  root: HTMLElement = document.documentElement,
) {
  const dark = window.matchMedia?.("(prefers-color-scheme: dark)");
  const apply = () => {
    root.dataset.theme = dark?.matches ? "dark" : "light";
  };
  apply();
  dark?.addEventListener?.("change", apply);
}
