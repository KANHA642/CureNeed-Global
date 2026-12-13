import SiteNav, { Footer } from "../site-nav";

import { getChatGPTUser } from '../chatgpt-auth';
import LogoutForm from './logout-form';

export default async function Logout() {
    const user = await getChatGPTUser().catch(() => null);
    return (
        <>
            <SiteNav />

            <main id="main-content" className="login-page">
                <section className="surface login-card">
                    <h1>Sign out?</h1>
                    <p>Your projects and course progress will remain saved.</p>

                    <LogoutForm account={user?.userId ?? ""} />

                    <p>
                        <a href="/portal">Back to dashboard</a>
                    </p>
                </section>
            </main>

            <Footer />
        </>
    );
}