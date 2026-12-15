'use client';

import { ReactNode, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import Sidebar from './Sidebar';
import { ToastContainer } from '@/components/ui/Toast';
import { PageLoader } from '@/components/ui/index';
import ThemeToggle from '@/components/theme/ThemeToggle';

interface DashboardLayoutProps {
  children: ReactNode;
  title?: string;
}

export default function DashboardLayout({ children, title }: DashboardLayoutProps) {
  const { user, loading, signOutState, logout, cancelSignOut } = useAuth();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [user, loading, router]);

  if (loading) {
    return (
      <div className="app-canvas flex min-h-screen items-center justify-center">
        <PageLoader />
      </div>
    );
  }

  if (!user) return null;

  // Hide workspace data while sign-out is in flight or has failed.
  if (signOutState !== 'idle') {
    return (
      <div className="app-canvas flex min-h-screen items-center justify-center px-4">
        <title>Signing out · TaskFlow</title>
        {signOutState === 'pending' ? (
          <div role="status" className="flex flex-col items-center gap-3 text-sm text-gray-500">
            <PageLoader />
            Signing out…
          </div>
        ) : (
          <div role="alert" className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
            <h1 className="text-base font-bold text-gray-900">You are still signed in</h1>
            <p className="mt-2 text-sm text-gray-600">
              TaskFlow could not reach the server to end your session. Anyone using this browser can still
              open your workspace. Check your connection and try again.
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => void logout()}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                Retry sign out
              </button>
              <button
                type="button"
                onClick={cancelSignOut}
                className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Back to workspace
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="app-canvas fixed inset-0 flex overflow-hidden">
      {title && <title>{`${title} · TaskFlow`}</title>}
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex h-dvh min-w-0 flex-1 flex-col overflow-hidden">
        <header className="app-header sticky top-0 z-20 flex h-[76px] shrink-0 items-center gap-4 border-b px-4 sm:px-6 lg:px-10">
          <button
            type="button"
            className="menu-button flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-colors lg:hidden"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label={sidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={sidebarOpen}
            aria-controls="workspace-sidebar"
          >
            {sidebarOpen ? (
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            ) : (
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
          {title && (
            <div className="flex-1 min-w-0">
              <p className="hidden text-[10px] font-bold uppercase tracking-[.18em] text-blue-600 sm:block">TaskFlow workspace</p>
              <h1 className="truncate text-base font-bold tracking-tight text-gray-900 sm:text-[17px]">{title}</h1>
            </div>
          )}
          {!title && <div className="flex-1" />}
          <ThemeToggle />
        </header>

        <main className="workspace-scroll-region min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-7 lg:px-10 lg:py-9">
          <div className="mx-auto w-full max-w-[1380px] pb-10">{children}</div>
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}
