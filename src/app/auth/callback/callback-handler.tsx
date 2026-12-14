"use client";

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { pb } from "@/lib/pocketbase";
import { useAuthStore } from "@/store/auth-store";

// redirect_uri HARUS identik persis dengan yang dikirim ke Google saat login
// (lihat login-popover-button.tsx: window.location.origin + "/auth/oauth2-redirect").
// Dulu di sini memakai NEXT_PUBLIC_POCKETBASE_URL + "/api/oauth2-redirect" yang
// selalu mismatch -> exchange code pasti gagal bila rute ini pernah terpakai.
const REDIRECT_URI =
  (typeof window !== "undefined" ? window.location.origin : "") +
  "/auth/oauth2-redirect";

const LS_KEY = "kitsune_oauth_verifier";

export default function CallbackHandler() {
  const router = useRouter();
  const params = useSearchParams();
  const ran = useRef(false);
  const auth = useAuthStore();

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    (async () => {
      const code = params.get("code");
      const verifier = localStorage.getItem(LS_KEY) || "";

      if (!code) {
        router.replace("/?error=oauth_no_code");
        return;
      }
      if (!verifier) {
        router.replace("/?error=oauth_missing_verifier");
        return;
      }

      try {
        // PKCE verifier yang sama dengan tantangan yang dikirim ke Google.
        // Pure HTTP POST — tidak butuh koneksi realtime/SSE.
        const authData = await pb
          .collection("users")
          .authWithOAuth2Code(
            "google",
            code,
            verifier,
            REDIRECT_URI,
            { username: undefined },
            {},
            {}
          );

        if (authData && pb.authStore.record) {
          localStorage.removeItem(LS_KEY);

          // Pastikan username terisi (Google tak selalu mengirim username)
          try {
            const rec: any = pb.authStore.record;
            if (!rec.username) {
              const fallback =
                rec?.email?.split("@")[0] || rec?.id?.slice(0, 8) || "user";
              await pb.collection("users").update(rec.id, {
                username: fallback,
              });
            }
          } catch {
            /* non-fatal: username bisa diisi dari halaman profil */
          }

          auth.setAuth({
            id: pb.authStore.record.id,
            email: pb.authStore.record.email,
            username: (pb.authStore.record as any).username,
            avatar: (pb.authStore.record as any).avatar,
            collectionId: pb.authStore.record.collectionId,
            collectionName: pb.authStore.record.collectionName,
            autoSkip: (pb.authStore.record as any).autoSkip,
            created: pb.authStore.record.created,
          });

          router.replace("/?login=success");
          return;
        }

        router.replace("/?error=oauth_failed");
      } catch (err: any) {
        console.error("OAuth2 callback error:", err);
        const msg = encodeURIComponent(
          String(err?.message || err?.status || "unknown").slice(0, 80)
        );
        router.replace(`/?error=oauth_exchange&detail=${msg}`);
      }
    })();
  }, [params, router, auth]);

  return (
    <div className="flex h-screen w-full items-center justify-center bg-slate-950 text-white">
      <p className="text-sm">Memproses login Google…</p>
    </div>
  );
}
