import SiteNav, { Footer } from '../site-nav';
import AcademyCatalog from '../catalog-client';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Academy | CureNeed Global',
  description: 'Browse self-paced courses by subject, compare lesson counts and prices, and continue learning in your workspace.',
};

export default function Courses() {
  return <div className="public-site"><SiteNav/><AcademyCatalog/><Footer/></div>;
}
