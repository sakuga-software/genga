import { DashboardPage } from 'genga/admin';
import { requireGenga } from './legacy';
import type { Route } from './+types/dashboard';

export const loader = ({ request }: Route.LoaderArgs) => requireGenga().admin.dashboard(request);

export default DashboardPage;
