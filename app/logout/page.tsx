import SiteNav, { Footer } from "../site-nav";

export default function Logout() {
    return (
        <>
            <SiteNav />

            <main id="main-content" className="login-page">
                <section className="surface login-card">
                    <h1>Sign out?</h1>
                    <p>Your projects and course progress will remain saved.</p>

                    <form action="/api/auth/logout" method="post">
                        <button type="submit" className="btn dark full">
                            Sign out
                        </button>
                    </form>

                    <p>
                        <a href="/portal">Back to dashboard</a>
                    </p>
                </section>
            </main>

            <Footer />
        </>
    );
}