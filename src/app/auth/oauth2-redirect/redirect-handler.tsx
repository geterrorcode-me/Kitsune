"use client";

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { pb } from "@/lib/pocketbase";
import { useAuthStore } from "@/store/auth-store";

const LS_KEY = "kitsune_oauth_verifier";

export default function RedirectHandler() {
  const router = useRouter();
  const params = useSearchParams();
  const ran = useRef(false);
  const auth = useAuthStore();

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    (async () => {
      const code = params.get("code");
      const oauthError = params.get("error");
      const verifier = localStorage.getItem(LS_KEY) || "";

      if (oauthError) {
        router.replace("/?error=oauth_" + oauthError);
        return;
      }
      if (!code || !verifier) {
        router.replace("/?error=oauth_missing_code_or_verifier");
        return;
      }

      try {
        // Tukar code → sesi login. Murni HTTP (POST), tidak butuh realtime/SSE.
        const authData = await (pb as any).collection("users").authWithOAuth2Code?.(
          "google",
          code,
          verifier,
          window.location.origin + "/auth/oauth2-redirect",
          {},
          {},
          {}
        );

        if (authData) {
          localStorage.removeItem(LS_KEY);

          // Pastikan username terisi (Google tak selalu kirim username)
          try {
            const rec: any = pb.authStore.record;
            if (rec && !rec.username) {
              const fallback =
                rec?.email?.split("@")[0] || rec?.id?.slice(0, 8) || "user";
              await pb.collection("users").update(rec.id, { username: fallback });
            }
          } catch {
            /* non-fatal */
          }

          const r: any = pb.authStore.record;
          auth.setAuth({
            id: r.id,
            email: r.email,
            username: r.username,
            avatar: r.avatar,
            collectionId: r.collectionId,
            collectionName: r.collectionName,
            autoSkip: r.autoSkip,
            created: r.created,
          });

          router.replace("/?login=success");
          return;
        }
        router.replace("/?error=oauth_failed");
      } catch (err: any) {
        console.error("OAuth2 exchange error:", err);
        router.replace(
          "/?error=oauth_exchange&detail=" +
            encodeURIComponent(String(err?.message || "unknown").slice(0, 80))
        );
      }
    })();
  }, [params, router, auth]);

  return (
    <div className="flex h-screen w-full items-center justify-center bg-slate-950 text-white">
      <p className="text-sm">Memproses login Google…</p>
    </div>
  );
}
