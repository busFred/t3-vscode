import "../shared/sourceText";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { installNativeUndo } from "./nativeUndo";
import { installComposing } from "./borrowedFocus";
import { installOwnUndo } from "./ownUndo";
import "./styles/tokens.css";

// Keep portable dark utility classes aligned; colors come from native VS Code variables.
const syncTheme = () => {
  const dark = document.body.classList.contains("vscode-dark") || document.body.classList.contains("vscode-high-contrast");
  document.documentElement.classList.toggle("dark", dark);
};
syncTheme();
new MutationObserver(syncTheme).observe(document.body, { attributes: true, attributeFilter: ["class"] });

installNativeUndo(window);
installOwnUndo(document);
installComposing(document);

const container = document.getElementById("root");
if (container) {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
