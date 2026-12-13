import { limitUser } from '@/lib/rate-limit';
import { readJsonObject } from '@/lib/request-body';
import { env } from "cloudflare:workers";
import {
    user,
    owned,
    text,
    run,
    fail,
    json,
    AppError,
} from "@/lib/server";

type PaymentConfig = {
    APP_ORIGIN?: string;
    PAYMENTS_ENABLED?: string;
    STRIPE_SECRET_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
};

type CheckoutResponse = {
    id?: string;
    url?: string;
    expires_at?: number;
};

export async function POST(request: Request) {
    try {
        const config = env as unknown as PaymentConfig;

        if (!config.APP_ORIGIN) {
            throw new AppError("APP_ORIGIN is not configured.", 503);
        }

        const origin = new URL(config.APP_ORIGIN).origin;

        if (request.headers.get("origin") !== origin) {
            throw new AppError("Invalid request origin.", 403);
        }

        const currentUser = await user(); await limitUser(currentUser, 'CHECKOUT');

        if (
            config.PAYMENTS_ENABLED !== "true" ||
            !config.STRIPE_SECRET_KEY ||
            !config.STRIPE_WEBHOOK_SECRET
        ) {
            throw new AppError(
                "Online payments are not connected yet. Please contact the team.",
                503
            );
        }

        const body: unknown = await readJsonObject(request, 4096);

        if (
            !body ||
            typeof body !== "object" ||
            !("id" in body) ||
            typeof body.id !== "string"
        ) {
            throw new AppError("Invoice ID is required.", 400);
        }

        const invoice = await owned(
            "invoices",
            text(body.id, 100),
            currentUser
        );

        if (invoice.user_id !== currentUser.id) {
            throw new AppError(
                "Only the invoice owner can start checkout.",
                403
            );
        }

        if (invoice.status !== "unpaid") {
            throw new AppError("This invoice is not awaiting payment.");
        }

        if (
            !Number.isSafeInteger(invoice.amount) ||
            invoice.amount <= 0
        ) {
            throw new AppError("Invalid invoice amount.");
        }

        if (
            typeof invoice.checkout_url === "string" &&
            invoice.checkout_expires > Date.now() / 1000 &&
            new URL(invoice.checkout_url).origin ===
            "https://checkout.stripe.com"
        ) {
            return json({ url: invoice.checkout_url });
        }

        const form = new URLSearchParams({
            mode: "payment",
            success_url:
                origin + "/portal?view=invoices&payment=returned",
            cancel_url:
                origin + "/portal?view=invoices&payment=cancelled",
            client_reference_id: invoice.id,
            "metadata[invoice_id]": invoice.id,
            "metadata[user_id]": currentUser.id,
            "line_items[0][price_data][currency]":
                invoice.currency.toLowerCase(),
            "line_items[0][price_data][unit_amount]":
                String(invoice.amount),
            "line_items[0][price_data][product_data][name]":
                invoice.description,
            "line_items[0][quantity]": "1",
            customer_email: currentUser.email,
        });

        const bytes = await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(
                invoice.id + ":" + (invoice.checkout_session || "initial")
            )
        );

        const idempotencyKey = Array.from(new Uint8Array(bytes))
            .map((value) => value.toString(16).padStart(2, "0"))
            .join("");

        const response = await fetch(
            "https://api.stripe.com/v1/checkout/sessions",
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${config.STRIPE_SECRET_KEY}`,
                    "Content-Type": "application/x-www-form-urlencoded",
                    "Idempotency-Key": idempotencyKey,
                },
                body: form,
            }
        );

        if (!response.ok) {
            throw new AppError(
                "Checkout is unavailable. Please try again later.",
                502
            );
        }

        const session =
            (await response.json()) as CheckoutResponse | null;

        if (
            !session ||
            typeof session.id !== "string" ||
            typeof session.url !== "string" ||
            typeof session.expires_at !== "number" ||
            new URL(session.url).origin !== "https://checkout.stripe.com"
        ) {
            throw new AppError("Invalid checkout response.", 502);
        }

        await run(
            `UPDATE invoices
       SET checkout_session=?, checkout_url=?, checkout_expires=?
       WHERE id=? AND status='unpaid'`,
            session.id,
            session.url,
            session.expires_at,
            invoice.id
        );

        return json({ url: session.url });
    } catch (error) {
        return fail(error);
    }
}