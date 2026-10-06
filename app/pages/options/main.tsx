import "../shared/install";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { SectionErrorBoundary } from "@/components/section-error-boundary";

import "../shared/page.css";
import { framed } from "../shared/frame-guard";
import { LicencePage } from "./LicencePage";

if (!framed())
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <SectionErrorBoundary section="The licence page">
        <LicencePage />
      </SectionErrorBoundary>
    </StrictMode>,
  );
