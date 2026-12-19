/**
 * On a Google Classroom class page: a Class list button, which opens the
 * extension's sidebar on that class's students, as the gradebook
 * toolbar's Class list does on Toddle (issue 184). The sidebar is the
 * shared one (src/features/student-sidebar), unchanged; only where the
 * click comes from is Classroom's.
 *
 * The class is the one whose address on Classroom (its alternateLink, from
 * Classroom's API) has the page's /c/<segment>: matched, never decoded.
 * The teacher's first click signs them in to Google, if they are not
 * already.
 */
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { feature } from "@/features/registry";
import type { ClassLists } from "@/features/student-sidebar";
import { List } from "@/lib/icons";
import { useStore } from "@/lib/store";
import { mountFeature, type Mounted } from "@/runtime/mount";

import { classSegment } from "./classroom";
import type { ClassroomData, ClassroomError } from "./classroom-data";

/** The class among the teacher's whose Classroom address ends in the
    page's segment, or null. Pure. */
export function courseForSegment(
  courses: readonly { id: string; link: string }[],
  segment: string,
): string | null {
  for (const c of courses) {
    try {
      if (classSegment(new URL(c.link).pathname) === segment) return c.id;
    } catch {
      /* no address: not this one */
    }
  }
  return null;
}

/** What the button says when it cannot open the list. Pure. */
export function whyNot(reason: ClassroomError | "not-yours"): string {
  switch (reason) {
    case "not-set-up":
      return "Google Classroom sign-in isn't set up in this version yet.";
    case "signed-out":
      return "Sign in to Google to see this class's students.";
    case "refused":
      return "Google Classroom didn't share this class's list.";
    case "not-yours":
      return "This class isn't one you teach.";
    case "failed":
      return "Couldn't reach Google Classroom. Try again in a moment.";
  }
}

export function startClassroomLaunch(
  css: string,
  lists: ClassLists,
  data: ClassroomData,
): void {
  let mounted: Mounted | null = null;
  let known: { id: string; link: string }[] | null = null;

  function Launch() {
    const on = useStore(lists.on);
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState("");
    if (!on) return null;
    async function open() {
      const segment = classSegment(window.location.pathname);
      if (!segment || busy) return;
      setBusy(true);
      setNote("");
      try {
        const why = await data.signIn();
        if (why) return setNote(whyNot(why));
        known ??= await data.courses();
        let id = courseForSegment(known, segment);
        if (!id) {
          /* a class added since: ask once more */
          known = await data.courses();
          id = courseForSegment(known, segment);
        }
        if (!id) return setNote(whyNot("not-yours"));
        lists.open(id);
      } catch {
        setNote(whyNot("failed"));
      } finally {
        setBusy(false);
      }
    }
    return (
      <div className="flex flex-col items-end gap-sm">
        {note && (
          <p
            role="status"
            className="max-w-72 rounded-[var(--r-card)] border border-border bg-card px-base py-sm text-sm text-foreground shadow-md"
          >
            {note}
          </p>
        )}
        <Button
          variant="outline"
          size="toddle"
          className="cursor-pointer gap-sm bg-card shadow-md"
          title="This class's students, in the sidebar"
          aria-busy={busy}
          onClick={() => void open()}
        >
          <List aria-hidden="true" focusable="false" className="size-5" />
          <span>Class list</span>
        </Button>
      </div>
    );
  }

  /* Classroom is a single-page app: the button comes and goes with the
     class page, checked as the address changes. */
  let path = "";
  function follow() {
    if (window.location.pathname === path) return;
    path = window.location.pathname;
    const onClass = classSegment(path) !== null;
    if (onClass && !mounted?.host.isConnected)
      mounted = mountFeature(feature("student-sidebar"), Launch, {
        css,
        hostStyle:
          "position:fixed;right:24px;bottom:24px;z-index:2147483000;display:block",
      });
    else if (!onClass && mounted) {
      mounted.unmount();
      mounted = null;
    }
  }
  follow();
  window.addEventListener("popstate", follow);
  setInterval(follow, 1000);
}
