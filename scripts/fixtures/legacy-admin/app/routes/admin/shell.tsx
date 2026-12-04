import { AdminErrorPage } from 'genga/admin';
import adminCss from 'genga/admin.css?url';
import { Outlet } from 'react-router';
import { requireGenga } from './legacy';

export const links = () => [{ rel: 'stylesheet', href: adminCss }];

export function loader() {
  requireGenga();
  return null;
}

export default function AdminShellRoute() {
  return <Outlet />;
}

export function ErrorBoundary() {
  return <AdminErrorPage />;
}
