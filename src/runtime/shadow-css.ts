/**
 * Tailwind v4 declares its internal variables (--tw-border-style,
 * --tw-ring-shadow, …) with @property, and leans on their initial values.
 * Chrome does not register @property inside a shadow root, so in one of
 * ours those variables would be unset and every border, ring and shadow
 * that reads them would quietly vanish. This gives each such variable its
 * initial value the plain way, for everything in the shadow root. Pure.
 */
export function shadowSafe(css: string): string {
  const defaults: string[] = [];
  const re = /@property\s+(--[\w-]+)\s*\{([^}]*)\}/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    const [, name, body = ""] = m;
    const value = /initial-value\s*:\s*([^;]+);?/.exec(body)?.[1];
    if (name && value) defaults.push(`${name}:${value.trim()}`);
  }
  if (!defaults.length) return css;
  /* first, in its own layer below Tailwind's, so any utility still wins */
  return (
    `@layer properties{:host,*,::before,::after,::backdrop{${defaults.join(";")}}}\n` +
    css
  );
}
