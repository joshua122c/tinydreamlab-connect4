import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

const root = document.getElementById("root");

function syncTouchViewportFit() {
  const isTouchDevice =
    navigator.maxTouchPoints > 0 || window.matchMedia("(pointer: coarse)").matches;
  const screenWidth = Math.max(window.screen.width, window.screen.availWidth, 1);
  const viewportLooksLikeDesktop = window.innerWidth > 600 && window.innerWidth / screenWidth > 1.35;

  document.documentElement.classList.toggle(
    "touch-desktop-viewport",
    isTouchDevice && viewportLooksLikeDesktop,
  );
}

syncTouchViewportFit();
window.addEventListener("resize", syncTouchViewportFit);
window.addEventListener("orientationchange", syncTouchViewportFit);

if (root) {
  createRoot(root).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
