import { AdminAppLayout } from 'genga/admin';
import { requireGenga } from './legacy';
import type { Route } from './+types/app';

export const loader = ({ request }: Route.LoaderArgs) => requireGenga().admin.layout(request);

export default AdminAppLayout;
