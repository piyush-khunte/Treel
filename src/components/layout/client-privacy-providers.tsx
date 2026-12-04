"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const CookieBanner = dynamic(
  () => import("@/components/layout/cookie-banner").then((mod) => mod.CookieBanner),
  { ssr: false }
);

const ConsentScriptLoader = dynamic(
  () => import("@/components/privacy/consent-script-loader").then((mod) => mod.ConsentScriptLoader),
  { ssr: false }
);

export function ClientPrivacyProviders() {
  const [active, setActive] = useState(false);

  useEffect(() => {
    let done = false;
    const activate = () => {
      if (done) return;
      done = true;
      setActive(true);
      events.forEach((ev) => window.removeEventListener(ev, activate));
      clearTimeout(timer);
    };
    const events: (keyof WindowEventMap)[] = ["scroll", "pointerdown", "touchstart", "keydown"];
    events.forEach((ev) => window.addEventListener(ev, activate, { once: true, passive: true }));
    // 4-second fallback so first-time visitors still see the cookie banner promptly.
    const timer = setTimeout(activate, 4000);
    return () => {
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, activate));
    };
  }, []);

  if (!active) return null;

  return (
    <>
      <ConsentScriptLoader />
      <CookieBanner />
    </>
  );
}

export default ClientPrivacyProviders;

