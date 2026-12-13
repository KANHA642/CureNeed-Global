import { limitNetwork } from '@/lib/rate-limit';
import { readJsonObject } from '@/lib/request-body';
import { fail, run } from '@/lib/server';
import { env } from "cloudflare:workers";
import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { verifyGoogleToken } from "@/lib/google-auth";
import {
    createSessionToken,
    SESSION_COOKIE,
    SESSION_MAX_AGE,
} from "@/lib/auth-session";

type AuthEnv = {
    GOOGLE_CLIENT_ID?: string;
    AUTH_SESSION_SECRET?: string;
    APP_ORIGIN?: string;
};

export async function POST(request: NextRequest) {
    const config = env as unknown as AuthEnv;
    const clientId = config.GOOGLE_CLIENT_ID;
    const secret = config.AUTH_SESSION_SECRET;
    const origin = config.APP_ORIGIN;

    if (
        !clientId ||
        !origin ||
        !secret ||
        !/^[a-f0-9]{64}$/i.test(secret)
    ) {
        return NextResponse.json(
            { error: "Login configuration is incomplete." },
            { status: 503 }
        );
    }

    if (request.headers.get("origin") !== origin) {
        return NextResponse.json(
            { error: "Invalid request origin." },
            { status: 403 }
        );
    }

    let body: unknown;
    try {
        await limitNetwork(request, 'EXCHANGE');
        body = await readJsonObject(request, 32 * 1024);
    } catch (error) {
        return fail(error);
    }

    const secure = new URL(origin).protocol === "https:";

    function reply(body: Record<string, unknown>, status = 200) {
        const response = NextResponse.json(body, { status });
        response.headers.set("Cache-Control", "no-store");
        response.cookies.set("cureneed_google_challenge", "", {
            httpOnly: true,
            sameSite: "lax",
            secure,
            path: "/api/auth",
            maxAge: 0,
        });
        return response;
    }

    let identity: Awaited<ReturnType<typeof verifyGoogleToken>>;

    try {
        const challenge = request.cookies.get(
            "cureneed_google_challenge"
        )?.value;

        if (!challenge) {
            return reply({ error: "Please restart Google login." }, 401);
        }

        const { payload } = await jwtVerify(
            challenge,
            new TextEncoder().encode(secret),
            {
                algorithms: ["HS256"],
                typ: "JWT",
                issuer: "cureneed-global",
                audience: "cureneed-google-challenge",
                requiredClaims: ["nonce", "iat", "exp"],
                maxTokenAge: "10m",
            }
        );

        if (typeof payload.nonce !== "string") {
            return reply({ error: "Invalid login challenge." }, 401);
        }


        if (!body || typeof body !== "object" || !("credential" in body) || typeof body.credential !== "string") {
            return reply({ error: "Google credential is missing." }, 400);
        }

        identity = await verifyGoogleToken(
            body.credential,
            clientId,
            payload.nonce
        );
    } catch {
        return reply(
            { error: "Google login could not be verified. Please try again." },
            401
        );
    }

    try {
        const userId = `google:${identity.googleId}`;

        await run(
            `INSERT INTO users (id, email, name, role, created)
       VALUES (?, ?, ?, 'client', ?)
       ON CONFLICT(id) DO NOTHING`,
            userId,
            identity.email,
            identity.name,
            new Date().toISOString()
        );

        const token = await createSessionToken(userId, secret);
        const response = reply({ success: true });

        response.cookies.set(SESSION_COOKIE, token, {
            httpOnly: true,
            sameSite: "lax",
            secure,
            path: "/",
            maxAge: SESSION_MAX_AGE,
        });

        return response;
    } catch {
        return reply(
            { error: "Could not create your login session. Please try again." },
            503
        );
    }
}