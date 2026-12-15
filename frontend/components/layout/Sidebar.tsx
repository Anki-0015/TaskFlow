'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { ProjectService } from '@/services/project.service';

const nav: { href: string; label: string; icon: string; adminOnly?: boolean }[] = [
  { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { href: '/projects',  label: 'Projects',  icon: 'projects' },
  { href: '/tasks',     label: 'Tasks',     icon: 'tasks' },
  { href: '/notifications', label: 'Notifications', icon: 'notifications' },
  { href: '/profile',   label: 'Profile',   icon: 'profile' },
  { href: '/admin', label: 'Admin', icon: 'admin', adminOnly: true },
];

function NavIcon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    dashboard: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>,
    projects: <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H10l2 2h7.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />,
    tasks: <><rect x="4" y="3.5" width="16" height="17" rx="2.5" /><path d="m8 11 2 2 5-5M8 16h8" /></>,
    notifications: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
    profile: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>,
    admin: <><path d="M12 3 20 6v5c0 5-3.3 8.2-8 10-4.7-1.8-8-5-8-10V6z" /><path d="m9 12 2 2 4-4" /></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

const DESKTOP_QUERY = '(min-width: 1024px)';
function subscribeToDesktop(callback: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener('change', callback);
  return () => query.removeEventListener('change', callback);
}

export default function Sidebar({ open, onClose }: SidebarProps) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  // Below the lg breakpoint the sidebar is an off-canvas drawer.
  const isDesktop = useSyncExternalStore(subscribeToDesktop, () => window.matchMedia(DESKTOP_QUERY).matches, () => true);
  const drawerOpen = open && !isDesktop;
  const asideRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  // As a drawer: move focus in when it opens, close on Escape, and return focus to the menu button.
  useEffect(() => {
    if (!drawerOpen) return;
    asideRef.current?.querySelector<HTMLElement>('a[href], button')?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      onCloseRef.current();
      document.querySelector<HTMLElement>('[aria-controls="workspace-sidebar"]')?.focus();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);
  const [pendingInvites, setPendingInvites] = useState(0);

  useEffect(() => {
    if (!user) return;
    const refreshPendingInvites = () => {
      ProjectService.getInvitations()
        .then((response) => setPendingInvites((response.data || []).filter((invite) => invite.status === 'PENDING').length))
        .catch(() => setPendingInvites(0));
    };
    refreshPendingInvites();
    window.addEventListener('taskflow:notifications-updated', refreshPendingInvites);
    return () => window.removeEventListener('taskflow:notifications-updated', refreshPendingInvites);
  }, [user]);

  return (
    <>
      {open && (
        <button
          type="button"
          className="mobile-drawer-backdrop fixed inset-0 z-30 lg:hidden"
          onClick={onClose}
          aria-label="Close navigation menu"
        />
      )}

      <aside
        ref={asideRef}
        // A closed drawer is off screen; keep keyboard focus and screen readers out of it.
        inert={!open && !isDesktop}
        id="workspace-sidebar"
        aria-label="Workspace navigation"
        className={`
          app-sidebar fixed inset-y-0 left-0 z-40 flex w-[272px] shrink-0 flex-col border-r
          transition-transform duration-200 ease-out
          ${open ? 'translate-x-0' : '-translate-x-full'}
          lg:sticky lg:top-0 lg:bottom-auto lg:h-dvh lg:translate-x-0
        `}
      >
        <div className="px-5 pb-8 pt-6">
          <Link href="/dashboard" onClick={onClose} className="group flex items-center gap-3 rounded-xl focus-visible:outline-none">
            <div className="brand-mark flex h-11 w-11 items-center justify-center rounded-[15px] transition-transform duration-200 group-hover:rotate-[-4deg] group-hover:scale-105">
              <span className="text-xs font-bold tracking-tight text-white">TF</span>
            </div>
            <div className="min-w-0">
              <span className="block text-[15px] font-bold tracking-tight text-gray-900">TaskFlow</span>
              <span className="block text-[11px] font-medium text-gray-500">Project workspace</span>
            </div>
          </Link>
        </div>

        <div className="workspace-label px-5 pb-2 text-[10px] font-bold uppercase tracking-[.18em]">Workspace</div>
        <nav aria-label="Main navigation" className="flex-1 space-y-1.5 overflow-y-auto px-3 py-2">
          {nav.filter((item) => !item.adminOnly || user?.role === 'admin').map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                aria-current={active ? 'page' : undefined}
                className={`workspace-nav-link flex items-center gap-3 rounded-xl px-3 py-3 text-[13px] font-medium transition-all duration-150 ${active ? 'workspace-nav-link-active font-semibold' : ''}`}
              >
                <span className="flex w-5 items-center justify-center"><NavIcon name={item.icon} /></span>
                {item.label}
                {item.href === '/notifications' && pendingInvites > 0 && (
                  <span className="ml-auto min-w-5 rounded-full bg-blue-600 px-1.5 py-0.5 text-center text-[10px] font-semibold leading-4 text-white" aria-label={`${pendingInvites} pending invitations`}>
                    {pendingInvites > 9 ? '9+' : pendingInvites}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-gray-100 px-3 py-4">
          {user && (
            <div className="user-chip mb-2 flex items-center gap-3 rounded-2xl px-3 py-3">
              <div className="brand-mark flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white">
                {user.name?.charAt(0).toUpperCase() || '?'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="truncate text-sm font-medium text-gray-900">{user.name}</p>
                <p className="truncate text-xs text-gray-500">{user.email || user.role}</p>
              </div>
            </div>
          )}
          <button
            onClick={() => void logout()}
            className="workspace-logout flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors duration-150"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 17l5-5-5-5M15 12H3" />
              <path d="M12 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" />
            </svg>
            Logout
          </button>
        </div>
      </aside>
    </>
  );
}
