/* The licence page's claim card: a claim link in, the key activated, no key
   ever shown or typed. */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LicenceApi, LicenceState } from "@/lib/extension";

import { ClaimCard, claimAndActivate } from "./ClaimCard";

const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE";
const KEY = "TEE1.payload.signature";

afterEach(cleanup);
beforeEach(() => {
  /* openWelcome() asks the background worker; there is none here */
  (globalThis as { chrome?: unknown }).chrome = {
    runtime: { sendMessage: vi.fn() },
  };
});

const server = (status: number, body: unknown) =>
  vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
  ) as unknown as typeof fetch;

function fakeLicence(state: Partial<LicenceState> = { valid: true }) {
  return {
    activate: vi.fn(async () => ({ ready: true, valid: false, ...state })),
  } as unknown as LicenceApi & { activate: ReturnType<typeof vi.fn> };
}

describe("claimAndActivate", () => {
  it("activates the key the link gives, through the usual activate()", async () => {
    const licence = fakeLicence({ valid: true });
    const out = await claimAndActivate(
      TOKEN,
      licence,
      server(200, { key: KEY, plan: "individual" }),
    );
    expect(out.ok).toBe(true);
    expect(licence.activate).toHaveBeenCalledWith(KEY);
    expect(out.text).not.toContain(KEY);
  });

  it("a link that does not work activates nothing", async () => {
    const licence = fakeLicence();
    const out = await claimAndActivate(
      TOKEN,
      licence,
      server(410, { state: "used" }),
    );
    expect(out.ok).toBe(false);
    expect(out.text).toMatch(/already been used/);
    expect(licence.activate).not.toHaveBeenCalled();
  });

  it("a key the extension refuses says why", async () => {
    const licence = fakeLicence({
      valid: false,
      reason: "That licence has expired.",
    });
    const out = await claimAndActivate(
      TOKEN,
      licence,
      server(200, { key: KEY, plan: "individual" }),
    );
    expect(out).toEqual({ ok: false, text: "That licence has expired." });
  });
});

describe("ClaimCard", () => {
  it("opened with #claim=<token>: redeems once, by itself", async () => {
    const licence = fakeLicence({ valid: true });
    const f = server(200, { key: KEY, plan: "individual" });
    render(
      <ClaimCard licence={licence} hash={`#claim=${TOKEN}`} fetchImpl={f} />,
    );
    expect(await screen.findByText(/Your licence is added/)).toBeTruthy();
    expect(f).toHaveBeenCalledTimes(1);
    expect(licence.activate).toHaveBeenCalledWith(KEY);
    expect(document.body.textContent).not.toContain(KEY);
  });

  it("with no claim in the address: nothing is sent", () => {
    const f = server(200, {});
    render(<ClaimCard licence={fakeLicence()} hash="" fetchImpl={f} />);
    expect(f).not.toHaveBeenCalled();
  });

  it("a pasted link is redeemed; anything else is refused before it is sent", async () => {
    const licence = fakeLicence({ valid: true });
    const f = server(200, { key: KEY, plan: "individual" });
    render(<ClaimCard licence={licence} hash="" fetchImpl={f} />);
    const input = screen.getByLabelText("Link from your licence email");
    fireEvent.change(input, { target: { value: "TEE1.a.key.instead" } });
    fireEvent.click(screen.getByRole("button", { name: "Add licence" }));
    expect(screen.getByRole("status").textContent).toMatch(
      /Paste the whole link/,
    );
    expect(f).not.toHaveBeenCalled();
    fireEvent.change(input, {
      target: { value: `https://licenses.nyuchi.com/claim#${TOKEN}` },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add licence" }));
    expect(await screen.findByText(/Your licence is added/)).toBeTruthy();
    expect(f).toHaveBeenCalledTimes(1);
  });
});
