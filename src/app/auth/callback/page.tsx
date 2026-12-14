import { Suspense } from "react";
import CallbackHandler from "./callback-handler";

export const dynamic = "force-dynamic";

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-white">Memproses login…</div>}>
      <CallbackHandler />
    </Suspense>
  );
}
