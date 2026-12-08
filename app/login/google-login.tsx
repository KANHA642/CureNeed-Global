"use client";

import Script from "next/script";
import { safeReturnPath } from "@/lib/return-path";
import { useEffect, useRef, useState } from "react";

type GoogleIdentity = {
    initialize: (options: {
        client_id: string;
        nonce: string;
        ux_mode: "popup";
        callback: (response: { credential: string }) => void;
    }) => void;
    renderButton: (
        element: HTMLElement,
        options: Record<string, string | number>
    ) => void;
};

export default function GoogleLogin() {
    const buttonRef = useRef<HTMLDivElement>(null);
    const [ready, setReady] = useState(false);
    const [status, setStatus] = useState("Loading Google login…");
    const [error, setError] = useState("");

    useEffect(() => {
        if (!ready) return;

        let cancelled = false;
        const controller = new AbortController();

        async function setup() {
            try {
                const response = await fetch("/api/auth/challenge", {
                    method: "POST",
                    credentials: "same-origin",
                    signal: controller.signal,
                });

                const data = (await response.json()) as {
                    error?: string;
                    clientId: string;
                    nonce: string;
                };

                if (!response.ok) {
                    throw new Error(data.error || "Unable to start login.");
                }

                if (cancelled || !buttonRef.current) return;

                const google = (
                    window as unknown as {
                        google?: { accounts: { id: GoogleIdentity } };
                    }
                ).google;

                if (!google) {
                    throw new Error("Google login could not load.");
                }

                google.accounts.id.initialize({
                    client_id: data.clientId,
                    nonce: data.nonce,
                    ux_mode: "popup",
                    callback: async ({ credential }) => {
                        if (cancelled) return;

                        setStatus("Signing you in…");
                        setError("");

                        try {
                            const result = await fetch("/api/auth/google", {
                                method: "POST",
                                credentials: "same-origin",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ credential }),
                            });

                            const body = (await result.json()) as {
                                error?: string;
                                success?: boolean;
                            };

                            if (!result.ok) {
                                throw new Error(body.error || "Login failed.");
                            }

                            const requested = new URLSearchParams(
                                window.location.search
                            ).get("return_to");

                            const safeTarget = safeReturnPath(requested);

                            window.location.assign(safeTarget);
                        } catch (err) {
                            if (cancelled) return;
                            setStatus("");
                            setError(
                                err instanceof Error ? err.message : "Login failed."
                            );
                        }
                    },
                });

                buttonRef.current.replaceChildren();

                google.accounts.id.renderButton(buttonRef.current, {
                    theme: "outline",
                    size: "large",
                    text: "continue_with",
                    shape: "rectangular",
                });

                setStatus("");
            } catch (err) {
                if (cancelled) return;
                setStatus("");
                setError(
                    err instanceof Error ? err.message : "Unable to load login."
                );
            }
        }

        void setup();

        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [ready]);

    return (
        <div>
            <Script
                src="https://accounts.google.com/gsi/client"
                strategy="afterInteractive"
                onReady={() => setReady(true)}
                onError={() => {
                    setStatus("");
                    setError("Google could not load. Please refresh and try again.");
                }}
            />

            <div ref={buttonRef} />

            {status && <p role="status">{status}</p>}

            {error && (
                <div role="alert">
                    <p>{error}</p>
                    <button
                        type="button"
                        className="btn dark"
                        onClick={() => window.location.reload()}
                    >
                        Try again
                    </button>
                </div>
            )}
        </div>
    );
}