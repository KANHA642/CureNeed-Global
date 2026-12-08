import { safeReturnPath } from '@/lib/return-path';
import SiteNav, { Footer } from "../site-nav";
import { getChatGPTUser } from "../chatgpt-auth";
import GoogleLogin from "./google-login";

export const dynamic = "force-dynamic";

export default async function Login({searchParams}: {searchParams: Promise<{return_to?: string}>}) {
    const target = safeReturnPath((await searchParams).return_to);
    const user = await getChatGPTUser();

    return (
        <>
            <SiteNav />

            <main id="main-content" className="login-page">
                <div>
                    <span className="eyebrow">YOUR CURENEED WORKSPACE</span>
                    <h1>
                        Build. Grow.
                        <br />
                        <em>Belong.</em>
                    </h1>
                    <p>
                        Your projects and learning journey, connected in one place.
                    </p>
                </div>

                <section className="surface login-card">
                    <h2>
                        {user ? "Welcome back." : "Welcome to CureNeed."}
                    </h2>

                    <p>
                        Access projects, quotations, invoices, support and your
                        learning progress.
                    </p>

                    {user ? (
                        <a className="btn dark full" href={target}>
                            Open my workspace
                        </a>
                    ) : (
                        <GoogleLogin />
                    )}

                    <p className="muted small">
                        New here? Your account is created on your first Google
                        sign-in.
                    </p>

                    <hr />

                    <p className="small">
                        Need help?{" "}
                        <a
                            className="text-action"
                            href="mailto:cureneedglobal@gmail.com"
                        >
                            Contact our team
                        </a>
                    </p>
                </section>
            </main>

            <Footer />
        </>
    );
}