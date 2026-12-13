import type { Metadata } from 'next';
import './globals.css';
import './public.css';
export const metadata:Metadata={title:'CureNeed Global | Research, Design & Digital Growth',description:'Research, branding, CRM automation and websites for your next stage of growth. Explore services and collaborate online with CureNeed Global.',icons:{icon:'/favicon.svg'}};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
