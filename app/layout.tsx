import { env } from 'cloudflare:workers';
import type { Metadata } from 'next';
import './globals.css';
import './public.css';
export const metadata:Metadata={title:'CureNeed Global | Research, Design & Digital Growth',description:'Research, branding, CRM automation and websites for your next stage of growth. Explore services and collaborate online with CureNeed Global.',icons:{icon:'/favicon.svg'}};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>
  {env.ACADEMIC_DEMO === 'read-only' && <aside style={{background:'#102b26',color:'#fff',textAlign:'center',padding:'12px',fontSize:'14px'}}>
    Academic demonstration · Read-only · Sample courses. Sign-in, project submissions and enrolment are unavailable.
  </aside>}
  {children}</body></html>}
