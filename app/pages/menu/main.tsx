import "../shared/install";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { SectionErrorBoundary } from "@/components/section-error-boundary";

import "../shared/page.css";
import { followSystemTheme } from "../shared/theme";
import { Menu } from "./Menu";

followSystemTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SectionErrorBoundary section="The menu">
      <Menu />
    </SectionErrorBoundary>
  </StrictMode>,
);
