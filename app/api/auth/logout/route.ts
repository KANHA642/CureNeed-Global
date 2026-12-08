import { env } from "cloudflare:workers";
import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth-session";

export async function POST(request: NextRequest) {
    const { APP_ORIGIN } = env as unknown as {
        APP_ORIGIN?: string;
    };

    if (!APP_ORIGIN) {
        return NextResponse.json(
            { error: "Login configuration is incomplete." },
            { status: 503 }
        );
    }

    if (request.headers.get("origin") !== APP_ORIGIN) {
        return NextResponse.json(
            { error: "Invalid request origin." },
            { status: 403 }
        );
    }

    const response = NextResponse.redirect(
        new URL("/login", APP_ORIGIN),
        303
    );

    const secure = new URL(APP_ORIGIN).protocol === "https:";

    response.cookies.set(SESSION_COOKIE, "", {
        httpOnly: true,
        sameSite: "lax",
        secure,
        path: "/",
        maxAge: 0,
    });

    response.cookies.set("cureneed_google_challenge", "", {
        httpOnly: true,
        sameSite: "lax",
        secure,
        path: "/api/auth",
        maxAge: 0,
    });

    response.headers.set("Cache-Control", "no-store");
    return response;
}