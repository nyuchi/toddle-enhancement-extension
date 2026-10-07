/**
 * A flag's text, drawn by Mzizi's markdown-renderer
 * (src/components/ui/markdown-renderer.tsx, installed from
 * api.mzizi.dev/v1/ui/markdown-renderer): the text is read into a typed
 * tree and drawn as React elements, so nothing in it is ever HTML on
 * Toddle's page. Rich text an editor stored as HTML is read as rich text
 * (`from="auto"`) without a DOM. Links keep only https addresses with a
 * host and no credentials (`links="https"`); any other link keeps its
 * words and loses its address. Headings start at h4, under the sidebar's
 * own headings.
 */
import { MarkdownRenderer } from "@/components/ui/markdown-renderer";

export function FlagText({ text }: { text: string }) {
  return (
    <MarkdownRenderer
      content={text}
      from="auto"
      links="https"
      headingBase={4}
      className="tee-sb-muted tee-sb-flag-text"
    />
  );
}
