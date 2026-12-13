import { Suspense } from "react";
import { SiteHeader } from "@/components/layout/SiteHeader";

export default function PlatformLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="flex min-h-screen flex-col bg-[#F3F6FA] text-slate-900">
      <Suspense
        fallback={
          <div className="h-16 border-b border-sky-200/20 bg-[#0B2239]/95" />
        }
      >
        <SiteHeader />
      </Suspense>
      <main className="flex-1 flex flex-col">{children}</main>
    </div>
  );
}
