import { Suspense } from "react";
import RedirectHandler from "./redirect-handler";

export const dynamic = "force-dynamic";

export default function OAuth2RedirectPage() {
  return (
    <Suspense fallback={<div className="p-10 text-white">Memproses login…</div>}>
      <RedirectHandler />
    </Suspense>
  );
}
