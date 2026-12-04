import { anton, rubik, baloo2 } from "@/app/fonts";
import React from "react";
import { SurakshaHeader } from "@/components/layout/suraksha-header";
import { SurakshaHighwayHelpBar } from "@/components/layout/suraksha-highway-help-bar";
import { SurakshaFloatingWhatsApp } from "@/components/suraksha/suraksha-floating-whatsapp";
import { CartProvider } from "@/lib/commerce/cart-context";
import "@/styles/tw-suraksha.css";

export default function SurakshaLayout({ children }: { children: React.ReactNode }) {
  return (
    <CartProvider>
    <div className={`suraksha-page min-h-screen bg-[#FEF3C7] text-[#451A03] font-rubik antialiased selection:bg-[#DC2626]/20 selection:text-[#451A03] ${anton.variable} ${rubik.variable} ${baloo2.variable}`}>
      {/* Suraksha Multilingual Rotator Zero-CLS CSS */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
            .srk-rotator {
              display: grid;
              position: relative;
            }
            .srk-rotator .srk-line {
              grid-area: 1 / 1;
              opacity: 0;
              transform: translateY(0.35em);
              transition: opacity 450ms ease, transform 450ms ease;
              pointer-events: none;
            }
            .srk-rotator .srk-line.is-active {
              opacity: 1;
              transform: none;
              pointer-events: auto;
            }
            .srk-rotator .srk-sr {
              position: absolute;
              width: 1px;
              height: 1px;
              overflow: hidden;
              clip: rect(0 0 0 0);
              white-space: nowrap;
            }
            @media (prefers-reduced-motion: reduce) {
              .srk-rotator .srk-line {
                transition: none !important;
                transform: none !important;
              }
            }
          `,
        }}
      />
      <SurakshaHeader />
      <main id="suraksha-main">{children}</main>
      <SurakshaHighwayHelpBar />
      <SurakshaFloatingWhatsApp />
    </div>
    </CartProvider>
  );
}
