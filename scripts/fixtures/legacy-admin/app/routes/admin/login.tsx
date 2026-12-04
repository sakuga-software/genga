import { LoginPage } from 'genga/admin';
import { requireGenga } from './legacy';
import type { Route } from './+types/login';

export const loader = ({ request }: Route.LoaderArgs) => requireGenga().admin.loginLoader(request);
export const action = ({ request }: Route.ActionArgs) => requireGenga().admin.loginAction(request);

export default LoginPage;
