"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/api";
import { getSafeAuthRedirect } from "@/lib/authRedirect";
import { useAuth } from "@/context/AuthContext";

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            el: HTMLElement,
            options: Record<string, unknown>
          ) => void;
        };
      };
    };
  }
}

export function GoogleAuthButton({ label = "Continuar con Google" }: { label?: string }) {
  const router = useRouter();
  const { refreshSession } = useAuth();
  const btnRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  useEffect(() => {
    if (!clientId || !btnRef.current) return;

    const scriptId = "google-gsi-script";
    const initGsi = () => {
      if (!window.google?.accounts?.id || !btnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (res) => {
          if (!res.credential) {
            setError("No se recibió credencial de Google.");
            return;
          }
          setLoading(true);
          setError(null);
          try {
            await apiFetch("/auth/google/verify", {
              method: "POST",
              body: JSON.stringify({ idToken: res.credential }),
            });
            await refreshSession();
            router.push(getSafeAuthRedirect());
          } catch (err) {
            setError(
              err instanceof ApiError
                ? err.message
                : "No se pudo verificar tu cuenta de Google."
            );
          } finally {
            setLoading(false);
          }
        },
      });

      btnRef.current.innerHTML = "";
      window.google.accounts.id.renderButton(btnRef.current, {
        theme: "outline",
        size: "large",
        shape: "pill",
        text: "continue_with",
        width: "100%",
      });
    };

    if (document.getElementById(scriptId)) {
      initGsi();
      return;
    }

    const script = document.createElement("script");
    script.id = scriptId;
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initGsi;
    document.body.appendChild(script);
  }, [clientId, refreshSession, router]);

  const handleOAuthRedirect = async () => {
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch<{ url: string }>("/auth/google/url");
      window.location.href = data.url;
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Configura GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET para habilitar Google."
      );
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2">
      {clientId ? (
        <div ref={btnRef} className="flex justify-center min-h-[44px]" />
      ) : (
        <button
          type="button"
          onClick={handleOAuthRedirect}
          disabled={loading}
          className="btn-secondary w-full text-sm sm:text-base"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.2 14.7 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
            />
          </svg>
          {loading ? "Verificando con Google..." : label}
        </button>
      )}
      {error && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
          {error}
        </p>
      )}
    </div>
  );
}
