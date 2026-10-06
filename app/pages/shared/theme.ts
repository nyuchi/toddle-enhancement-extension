/**
 * The extension's pages follow the system's light or dark setting. Mzizi's
 * tokens switch on data-theme="dark" (or .dark), not on the media query, so
 * this sets the attribute on <html> and keeps it in step, with the
 * matching color-scheme so Chrome's own parts (the scrollbar, form controls,
 * a select's list) are drawn dark too.
 */
export function followSystemTheme(
  root: HTMLElement = document.documentElement,
) {
  const dark = window.matchMedia?.("(prefers-color-scheme: dark)");
  const apply = () => {
    const theme = dark?.matches ? "dark" : "light";
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
  };
  apply();
  dark?.addEventListener?.("change", apply);
}
