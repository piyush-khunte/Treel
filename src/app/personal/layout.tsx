import React from "react";
import { PersonalConditionalHeader } from "@/components/layout/personal-conditional-header";
import { manrope } from "@/app/fonts";
import { CartProvider } from "@/lib/commerce/cart-context";
import "@/styles/tw-personal.css";

export default function PersonalLayout({ children }: { children: React.ReactNode }) {
  return (
    <CartProvider>
      <div className={`bg-[#FFFFFF] text-[#111827] min-h-screen font-manrope antialiased selection:bg-[#2563EB]/20 selection:text-[#111827] ${manrope.variable}`}>
        <PersonalConditionalHeader />
        <div>{children}</div>
      </div>
    </CartProvider>
  );
}
