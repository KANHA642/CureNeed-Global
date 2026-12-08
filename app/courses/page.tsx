import SiteNav,{Footer} from '../site-nav';import Catalog from '../catalog-client';
export const dynamic='force-dynamic';
export default function Courses(){return <><SiteNav/><Catalog kind="courses"/><Footer/></>}
