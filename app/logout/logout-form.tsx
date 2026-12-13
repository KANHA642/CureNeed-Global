'use client';
import { useRef } from 'react';
import { logoutEnquiries } from '@/lib/enquiry-draft';

export default function LogoutForm({account}: {account: string}) {
    const leaving = useRef(false);
    return <form action="/api/auth/logout" method="post" onSubmit={event => {
        event.preventDefault();
        if (leaving.current) return;
        leaving.current = true;
        const form = event.currentTarget;
        void logoutEnquiries(account).finally(() => form.submit());
    }}>
        <button type="submit" className="btn dark full">Sign out</button>
    </form>;
}
