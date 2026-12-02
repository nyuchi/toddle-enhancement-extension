import "../shared/install";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { SectionErrorBoundary } from "@/components/section-error-boundary";

import "../shared/page.css";
import { followSystemTheme } from "../shared/theme";
import { framed } from "../shared/frame-guard";
import { SettingsPage } from "./SettingsPage";

followSystemTheme();

if (!framed())
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <SectionErrorBoundary section="The settings page">
        <SettingsPage />
      </SectionErrorBoundary>
    </StrictMode>,
  );
