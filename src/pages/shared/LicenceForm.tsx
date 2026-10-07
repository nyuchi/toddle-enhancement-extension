/**
 * The licence form: paste a key, check it, store it. One form for the
 * licence page and the welcome page, so a key activates the same way
 * wherever it is entered. The checking itself is src/lib/licence.ts, on this
 * machine. The key is kept in this browser's storage and in Chrome's synced
 * storage (the user's own Chrome account), never sent to Nyuchi.
 */
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type LicenceApi, openWelcome } from "@/lib/extension";
import { cn } from "@/lib/utils";

type Message = { text: string; ok: boolean } | null;

export function LicenceForm({
  licence,
  activatedText,
  isWelcome = false,
  removable = false,
  labelVisible = true,
}: {
  licence: LicenceApi;
  /** Shown once a key activates. */
  activatedText: string;
  /** This form IS the welcome page: activating must not open another. */
  isWelcome?: boolean;
  /** Offer to remove the stored key (the licence page only). */
  removable?: boolean;
  labelVisible?: boolean;
}) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const activate = async () => {
    const k = key.trim();
    if (!k) {
      setMessage({ text: "Paste your licence key first.", ok: false });
      return;
    }
    setBusy(true);
    setMessage({ text: "Checking…", ok: true });
    const state = await licence.activate(k);
    setBusy(false);
    if (state.valid) {
      setKey("");
      setMessage({ text: activatedText, ok: true });
      if (!isWelcome) openWelcome();
    } else
      setMessage({ text: state.reason ?? "That key did not work.", ok: false });
  };

  const remove = () => {
    if (
      !window.confirm(
        "Remove the licence from this browser? The licensed features stop until a key is entered again.",
      )
    )
      return;
    licence.clear();
    setMessage({ text: "Licence removed from this machine.", ok: true });
  };

  return (
    <div className="flex flex-col gap-2" data-slot="licence-form">
      <Label htmlFor="key" className={cn(!labelVisible && "sr-only")}>
        Licence key
      </Label>
      <Textarea
        id="key"
        rows={3}
        spellCheck={false}
        autoComplete="off"
        placeholder="TEE1.…"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        className="font-mono text-sm"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          id="activate"
          type="button"
          size="sm"
          disabled={busy}
          onClick={() => void activate()}
        >
          Activate
        </Button>
        {removable && (
          <Button
            id="remove"
            type="button"
            variant="outline"
            size="sm"
            onClick={remove}
          >
            Remove licence
          </Button>
        )}
      </div>
      <p
        id="message"
        role="status"
        className={cn(
          "message min-h-5 text-sm",
          message && (message.ok ? "ok text-success" : "bad text-destructive"),
        )}
      >
        {message?.text}
      </p>
    </div>
  );
}
