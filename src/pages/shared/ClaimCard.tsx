/**
 * Claim a licence from the link in the purchase email (src/lib/claim.ts).
 *
 * The licence server's claim page opens this page with `#claim=<token>`
 * (through the background worker): the token is taken out of the address
 * bar at once and redeemed, and the key that comes back goes into the same
 * activate() as a typed key. A person who opened the link somewhere the
 * extension is not installed can paste the link here instead. No key is
 * ever shown or typed.
 */
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { claimFromHash, parseClaim, redeemClaim } from "@/lib/claim";
import { type LicenceApi, openWelcome } from "@/lib/extension";
import { cn } from "@/lib/utils";

type Message = { text: string; ok: boolean } | null;

export type ClaimOutcome = { ok: boolean; text: string };

/** Redeem a claim link and activate the key it gives. Never throws. */
export async function claimAndActivate(
  token: string,
  licence: Pick<LicenceApi, "activate">,
  /* tests only; redeemClaim's own default otherwise */
  fetchImpl?: typeof fetch,
): Promise<ClaimOutcome> {
  const got = await redeemClaim(token, fetchImpl);
  if (!got.ok) return { ok: false, text: got.message };
  const state = await licence.activate(got.key);
  if (state.valid)
    return {
      ok: true,
      text: "Your licence is added, here and on every computer where you're signed in to Chrome. Reload any open Toddle tab to pick it up.",
    };
  return {
    ok: false,
    text:
      state.reason ??
      "The licence came through but could not be activated. Write to support@nyuchi.com.",
  };
}

export function ClaimCard({
  licence,
  hash = typeof location === "undefined" ? "" : location.hash,
  fetchImpl,
}: {
  licence: LicenceApi;
  /** The page's location.hash (tests pass their own). */
  hash?: string;
  fetchImpl?: typeof fetch;
}) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const started = useRef(false);

  const claim = async (token: string) => {
    setBusy(true);
    setMessage({ text: "Adding your licence…", ok: true });
    const out = await claimAndActivate(token, licence, fetchImpl);
    setBusy(false);
    setMessage(out);
    if (out.ok) {
      setLink("");
      openWelcome();
    }
  };

  /* Opened from the claim page: redeem once, and take the token out of the
     address bar and history first. */
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = claimFromHash(hash);
    if (!token) return;
    try {
      history.replaceState(null, "", location.pathname);
    } catch {
      /* not a real page (tests) */
    }
    void claim(token);
  }, []);

  const submit = () => {
    const token = parseClaim(link);
    if (!token) {
      setMessage({
        text: "Paste the whole link from your licence email, the one that ends in /claim# and a long code.",
        ok: false,
      });
      return;
    }
    void claim(token);
  };

  return (
    <div className="flex flex-col gap-2" data-slot="claim-form">
      <p className="mb-2 max-w-prose text-sm text-muted-foreground">
        Your purchase email has a link that adds your licence: open it in
        Chrome, on this computer, and click Add it to Chrome. If you opened it
        somewhere else, paste the link here. It works once.
      </p>
      <Label htmlFor="claim-link">Link from your licence email</Label>
      <Input
        id="claim-link"
        type="url"
        spellCheck={false}
        autoComplete="off"
        value={link}
        onChange={(e) => setLink(e.target.value)}
        className="font-mono text-sm"
      />
      <div>
        <Button
          id="claim"
          type="button"
          size="sm"
          disabled={busy}
          onClick={submit}
        >
          Add licence
        </Button>
      </div>
      <p
        id="claim-message"
        role="status"
        className={cn(
          "min-h-5 text-sm",
          message && (message.ok ? "text-success" : "text-destructive"),
        )}
      >
        {message?.text}
      </p>
    </div>
  );
}
