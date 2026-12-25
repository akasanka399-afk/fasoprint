import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { getInitialRoute } from './lib/route';
import './index.css';

const initialRoute = getInitialRoute();

const LazyApp = lazy(() => import('./App.tsx'));
const LazySenderPage = lazy(() =>
  import('./components/CustomerSenderPage').then((mod) => ({
    default: mod.CustomerSenderPage,
  }))
);

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-4">
        <div className="h-24 bg-slate-200 rounded-2xl animate-pulse" />
        <div className="h-32 bg-slate-200 rounded-2xl animate-pulse" />
        <div className="h-24 bg-slate-200 rounded-2xl animate-pulse" />
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <Suspense fallback={<RouteLoadingFallback />}>
    {initialRoute.mode === 'sender' ? (
      <LazySenderPage shopCode={initialRoute.shopCode} />
    ) : (
      <LazyApp />
    )}
  </Suspense>
);
