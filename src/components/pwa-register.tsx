"use client";

import { useEffect } from "react";

export function PwaRegister() {
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Silencioso em ambientes que não suportam SW (ex.: HTTP não-localhost)
      });
    }
  }, []);

  return null;
}
