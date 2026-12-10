import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import './styles/index.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createRouter,
  Outlet,
  RootRoute,
  Route,
  RouterProvider,
  redirect
} from '@tanstack/react-router';
import { LocaleProvider } from './contexts/localeContext.tsx';
import * as m from './paraglide/messages.js';
import RootLayout from './routes/__root.tsx';

// Lazy load route components
const InvoiceListPage = React.lazy(() => import('./routes/invoices/index.tsx'));
const CreateInvoicePage = React.lazy(() => import('./routes/invoices/create.tsx'));
const EditInvoicePage = React.lazy(() => import('./routes/invoices/edit.tsx'));
const LoginPage = React.lazy(() => import('./routes/login.tsx'));

// Auth check helper
async function checkAuth() {
  try {
    const response = await fetch('/api/auth/me', {
      credentials: 'include'
    });
    return response.status === 200;
  } catch {
    return false;
  }
}

// Create root route
const rootRoute = new RootRoute({
  component: RootLayout
});

// Create login route
const loginRoute = new Route({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: () => (
    <Suspense fallback={<div>{m.common_loading()}</div>}>
      <LoginPage />
    </Suspense>
  )
});

// Create invoice routes: parent is a pure layout (Outlet); list is the index child
const invoicesRoute = new Route({
  getParentRoute: () => rootRoute,
  path: '/invoices',
  component: Outlet
});

const invoicesIndexRoute = new Route({
  getParentRoute: () => invoicesRoute,
  path: '/',
  beforeLoad: async () => {
    const isAuth = await checkAuth();
    if (!isAuth) {
      throw redirect({ to: '/login' });
    }
  },
  component: () => (
    <Suspense fallback={<div>{m.common_loading()}</div>}>
      <InvoiceListPage />
    </Suspense>
  )
});

const invoicesCreateRoute = new Route({
  getParentRoute: () => invoicesRoute,
  path: '/create',
  beforeLoad: async () => {
    const isAuth = await checkAuth();
    if (!isAuth) {
      throw redirect({ to: '/login' });
    }
  },
  component: () => (
    <Suspense fallback={<div>{m.common_loading()}</div>}>
      <CreateInvoicePage />
    </Suspense>
  )
});

const invoicesEditRoute = new Route({
  getParentRoute: () => invoicesRoute,
  path: '/$id/edit',
  beforeLoad: async () => {
    const isAuth = await checkAuth();
    if (!isAuth) {
      throw redirect({ to: '/login' });
    }
  },
  component: () => (
    <Suspense fallback={<div>{m.common_loading()}</div>}>
      <EditInvoicePage />
    </Suspense>
  )
});

// Create route tree
const routeTree = rootRoute.addChildren([
  loginRoute,
  invoicesRoute.addChildren([invoicesIndexRoute, invoicesCreateRoute, invoicesEditRoute])
]);

// Create router
const router = createRouter({
  routeTree,
  defaultNotFoundComponent: () => <div>{m.errors_not_found()}</div>
});

// Create query client
const queryClient = new QueryClient();

// Render app
const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element not found');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <RouterProvider router={router} />
      </LocaleProvider>
    </QueryClientProvider>
  </React.StrictMode>
);
