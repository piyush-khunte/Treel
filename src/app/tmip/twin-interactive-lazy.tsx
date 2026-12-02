"use client";

import dynamic from "next/dynamic";

const TwinInteractive = dynamic(
  () => import("./twin-interactive").then((mod) => mod.TwinInteractive),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-[6px] border border-[rgba(59,130,246,0.15)] bg-[rgba(59,130,246,0.03)] p-3 sm:p-4 lg:p-5 shadow-2xl overflow-hidden">
        <div className="w-full max-w-[1080px] mx-auto flex flex-col items-center justify-center relative bg-[#050A17]/80 rounded-[4px] border border-slate-400/10 p-2 sm:p-3 lg:p-4">
          <div className="relative w-full aspect-[1920/911] rounded-[3px] bg-[#080E1E]/60" />
          <div className="h-[24px] mt-1.5 sm:mt-2" />
        </div>
      </div>
    ),
  }
);

export function TwinInteractiveLazy() {
  return <TwinInteractive />;
}

export default TwinInteractiveLazy;
