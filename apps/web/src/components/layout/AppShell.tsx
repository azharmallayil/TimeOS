import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  Cpu,
  Crown,
  FileBarChart2,
  GitBranch,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MailCheck,
  Monitor,
  Moon,
  Plus,
  Radio,
  Settings,
  Smartphone,
  Sparkles,
  Sun,
  UserCircle2,
  Users,
  Wallet,
  Webhook,
} from 'lucide-react';
import {
  Badge,
  GlassDropdown,
  GlassHeader,
  GlassSidebar,
  SearchInput,
  StatusIndicator,
  type SidebarNavSection,
} from '@timeos/ui';
import { CompanyLogo } from '@/components/common/CompanyLogo';
import { resolveAssetUrl } from '@/lib/api';
import { useAuth } from '@/providers/auth-context';
import { useTheme, type Theme } from '@/providers/theme-context';

export interface AppShellProps {
  activePath: string;
  onNavigate: (path: string) => void;
  children: ReactNode;
}

const navQuickLinks = [
  { label: 'Dashboard', href: '/dashboard', keywords: 'overview metrics home' },
  { label: 'Mobile PWA', href: '/mobile', keywords: 'mobile clock gps geofence offline pwa' },
  { label: 'Self-Service', href: '/self-service', keywords: 'ess my timesheet leave balance dispute' },
  { label: 'Live Attendance', href: '/live-attendance', keywords: 'punches real-time stream adms' },
  { label: 'Attendance Records', href: '/attendance-records', keywords: 'timesheets daily logs' },
  { label: 'Shifts', href: '/shifts', keywords: 'roster schedule rotation swaps' },
  { label: 'Leave & Overtime', href: '/leave-overtime', keywords: 'leave accrual holidays announcements' },
  { label: 'Employees', href: '/employees', keywords: 'staff directory hr documents import' },
  { label: 'Devices', href: '/devices', keywords: 'zkteco terminals adms gateway' },
  { label: 'Payroll Prep', href: '/payroll', keywords: 'payroll payable days deductions lock' },
  { label: 'Reports', href: '/reports', keywords: 'export pdf excel payroll' },
  { label: 'AI Intelligence', href: '/intelligence', keywords: 'ai anomalies trends recommendations assistant document expiry' },
  { label: 'Integrations & Alerts', href: '/integrations', keywords: 'api keys webhooks whatsapp notifications templates' },
  { label: 'Platform Console', href: '/platform', keywords: 'saas plans approvals suspension usage health support audit' },
  { label: 'Settings', href: '/settings', keywords: 'organization theme security access roles subscription support' },
];

export function AppShell({ activePath, onNavigate, children }: AppShellProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const {
    authContext,
    branches,
    selectedBranchId,
    setSelectedBranchId,
    switchOrganization,
    signOut,
  } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const sections: SidebarNavSection[] = useMemo(
    () => [
      {
        title: 'Overview',
        items: [
          {
            id: 'dashboard',
            label: 'Dashboard',
            href: '/dashboard',
            icon: <LayoutDashboard className="h-4 w-4" />,
          },
          {
            id: 'mobile-pwa',
            label: 'Mobile PWA',
            href: '/mobile',
            icon: <Smartphone className="h-4 w-4" />,
          },
          {
            id: 'self-service',
            label: 'Self-Service',
            href: '/self-service',
            icon: <UserCircle2 className="h-4 w-4" />,
          },
        ],
      },
      {
        title: 'Time & Attendance',
        items: [
          {
            id: 'live-attendance',
            label: 'Live Attendance',
            href: '/live-attendance',
            icon: <Radio className="h-4 w-4" />,
          },
          {
            id: 'attendance-records',
            label: 'Attendance Records',
            href: '/attendance-records',
            icon: <ListChecks className="h-4 w-4" />,
          },
          {
            id: 'shifts',
            label: 'Shifts',
            href: '/shifts',
            icon: <CalendarClock className="h-4 w-4" />,
          },
          {
            id: 'leave-overtime',
            label: 'Leave & Overtime',
            href: '/leave-overtime',
            icon: <MailCheck className="h-4 w-4" />,
          },
        ],
      },
      {
        title: 'Organization',
        items: [
          {
            id: 'employees',
            label: 'Employees',
            href: '/employees',
            icon: <Users className="h-4 w-4" />,
          },
          {
            id: 'devices',
            label: 'Devices',
            href: '/devices',
            icon: <Cpu className="h-4 w-4" />,
          },
          {
            id: 'payroll',
            label: 'Payroll Prep',
            href: '/payroll',
            icon: <Wallet className="h-4 w-4" />,
          },
          {
            id: 'reports',
            label: 'Reports',
            href: '/reports',
            icon: <FileBarChart2 className="h-4 w-4" />,
          },
          {
            id: 'intelligence',
            label: 'Intelligence',
            href: '/intelligence',
            icon: <Sparkles className="h-4 w-4" />,
          },
        ],
      },
      {
        title: 'System',
        items: [
          {
            id: 'integrations',
            label: 'Integrations',
            href: '/integrations',
            icon: <Webhook className="h-4 w-4" />,
          },
          ...(authContext?.user?.isPlatformAdmin
            ? [
              {
                id: 'platform',
                label: 'Platform Console',
                href: '/platform',
                icon: <Crown className="h-4 w-4" />,
              },
            ]
            : []),
          {
            id: 'settings',
            label: 'Settings',
            href: '/settings',
            icon: <Settings className="h-4 w-4" />,
          },
        ],
      },
    ],
    [authContext?.user?.isPlatformAdmin],
  );

  const matchingRoutes = useMemo(() => {
    const trimmed = globalQuery.trim().toLowerCase();
    if (!trimmed) return [];
    return navQuickLinks.filter(
      (item) =>
        item.label.toLowerCase().includes(trimmed) ||
        item.keywords.toLowerCase().includes(trimmed),
    );
  }, [globalQuery]);

  const themeIcon =
    theme === 'light' ? (
      <Sun className="h-4 w-4" />
    ) : theme === 'dark' ? (
      <Moon className="h-4 w-4" />
    ) : (
      <Monitor className="h-4 w-4" />
    );

  const themeItems: { id: Theme; label: string; icon: ReactNode }[] = [
    { id: 'light', label: 'Light Mode', icon: <Sun className="h-4 w-4" /> },
    { id: 'dark', label: 'Dark Mode', icon: <Moon className="h-4 w-4" /> },
    { id: 'system', label: `System (${resolvedTheme})`, icon: <Monitor className="h-4 w-4" /> },
  ];

  const activeMembership = authContext?.activeMembership ?? null;
  const memberships = authContext?.memberships ?? [];
  const activeBranch = branches.find((b) => b.id === selectedBranchId) ?? null;

  const companyDropdownItems = [
    ...memberships.map((m) => ({
      id: m.organizationId,
      label: m.organizationName,
      description: m.roleName,
      icon: m.organizationLogoUrl ? (
        <CompanyLogo src={m.organizationLogoUrl} name={m.organizationName} size="xs" />
      ) : m.organizationId === authContext?.activeOrganizationId ? (
        <Check className="h-4 w-4 text-brand-600" />
      ) : (
        <Building2 className="h-4 w-4" />
      ),
      onSelect: () => {
        if (m.organizationId !== authContext?.activeOrganizationId) {
          void switchOrganization(m.organizationId);
        }
      },
    })),
    ...(authContext?.user?.isPlatformAdmin
      ? [
        {
          id: 'register-client',
          label: 'Register Client',
          description: 'Open Platform Console onboarding',
          icon: <Plus className="h-4 w-4" />,
          onSelect: () => onNavigate('/platform'),
        },
      ]
      : []),
  ];

  const branchDropdownItems = [
    ...(activeMembership?.branchScopeMode !== 'assigned'
      ? [
        {
          id: 'all',
          label: 'All Accessible Branches',
          description: `${branches.length} active branch${branches.length === 1 ? '' : 'es'}`,
          icon: selectedBranchId === 'all' ? <Check className="h-4 w-4 text-brand-600" /> : undefined,
          onSelect: () => setSelectedBranchId('all'),
        },
      ]
      : []),
    ...branches.map((branch) => ({
      id: branch.id,
      label: branch.name,
      description: `${branch.code} · ${branch.timezone}`,
      icon: selectedBranchId === branch.id ? <Check className="h-4 w-4 text-brand-600" /> : undefined,
      onSelect: () => setSelectedBranchId(branch.id),
    })),
  ];

  const fullName = [authContext?.profile.firstName, authContext?.profile.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
  const displayName =
    authContext?.profile.displayName || fullName || authContext?.user.email || 'Account';

  return (
    <div className="timeos-canvas flex min-h-screen text-slate-900 dark:text-slate-100">
      <GlassSidebar
        brandName={activeMembership?.organizationName ?? 'TimeOS'}
        brandTagline={activeMembership ? 'TimeOS Workforce Cloud' : 'Workforce Cloud'}
        brandLogoUrl={resolveAssetUrl(activeMembership?.organizationLogoUrl)}
        sections={sections}
        activePath={activePath}
        onNavigate={onNavigate}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        footer={
          <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-2.5 text-xs dark:border-white/[0.08] dark:bg-slate-900/60">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {activeMembership ? activeMembership.organizationSlug : 'Tenant Scope'}
              </span>
              <StatusIndicator
                status={activeMembership ? 'online' : 'pending'}
                label={activeMembership ? 'RLS Active' : 'No Org'}
                size="sm"
              />
            </div>
            <p className="mt-1 truncate text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              {activeMembership ? `${activeMembership.roleName} · Verified` : 'Create or join an org'}
            </p>
          </div>
        }
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <GlassHeader
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          leftControls={
            <div className="flex items-center gap-2">
              <GlassDropdown
                align="start"
                label="Organizations"
                items={companyDropdownItems}
                trigger={
                  <button
                    type="button"
                    aria-label="Company selector"
                    className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200/85 bg-white/75 px-3 text-xs font-medium text-slate-700 hover:bg-white dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:bg-slate-900"
                  >
                    <CompanyLogo
                      src={activeMembership?.organizationLogoUrl}
                      name={activeMembership?.organizationName ?? 'TimeOS'}
                      size="xs"
                    />
                    <span className="hidden sm:inline max-w-[140px] truncate">
                      {activeMembership?.organizationName ?? 'Select Company'}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                  </button>
                }
              />

              <GlassDropdown
                align="start"
                label="Branch Scope"
                items={
                  branchDropdownItems.length > 0
                    ? branchDropdownItems
                    : [{ id: 'none', label: 'No assigned branches', disabled: true }]
                }
                trigger={
                  <button
                    type="button"
                    aria-label="Branch selector"
                    className="hidden sm:inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200/85 bg-white/75 px-3 text-xs font-medium text-slate-700 hover:bg-white dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:bg-slate-900"
                  >
                    <GitBranch className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                    <span className="max-w-[130px] truncate">
                      {activeBranch ? activeBranch.name : 'All Branches'}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                  </button>
                }
              />
            </div>
          }
          searchSlot={
            <div className="relative">
              <SearchInput
                ref={searchInputRef}
                value={globalQuery}
                onChange={setGlobalQuery}
                placeholder="Jump to module (e.g. Devices, Shifts)..."
                shortcutHint="⌘K"
                aria-label="Global module search"
              />
              {matchingRoutes.length > 0 && (
                <div className="absolute left-0 right-0 top-11 z-40 rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-xl backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/95">
                  {matchingRoutes.map((route) => (
                    <button
                      key={route.href}
                      type="button"
                      onClick={() => {
                        onNavigate(route.href);
                        setGlobalQuery('');
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <span>{route.label}</span>
                      <span className="font-mono text-[11px] text-slate-400">{route.href}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          }
          rightControls={
            <>
              <GlassDropdown
                label="Notifications"
                items={[
                  {
                    id: 'notif-config',
                    label: 'Notification Channels & Preferences',
                    description: 'Configure In-App, Email, Push & Paid WhatsApp',
                    onSelect: () => onNavigate('/integrations'),
                  },
                  {
                    id: 'mobile-alerts',
                    label: 'Mobile PWA Alerts & Notices',
                    description: 'Inspect geofence & company notices',
                    onSelect: () => onNavigate('/mobile'),
                  },
                ]}
                trigger={
                  <button
                    type="button"
                    aria-label="Notifications"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/85 bg-white/75 text-slate-600 hover:bg-white hover:text-slate-900 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:bg-slate-900"
                  >
                    <Bell className="h-4 w-4" />
                  </button>
                }
              />

              <GlassDropdown
                label="Appearance"
                widthClassName="w-48"
                items={themeItems.map((item) => ({
                  id: item.id,
                  label: item.label,
                  icon: item.icon,
                  onSelect: () => setTheme(item.id),
                }))}
                trigger={
                  <button
                    type="button"
                    aria-label="Theme selector"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/85 bg-white/75 text-slate-600 hover:bg-white hover:text-slate-900 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:bg-slate-900"
                  >
                    {themeIcon}
                  </button>
                }
              />

              <GlassDropdown
                label={authContext?.user.email ?? 'Account Session'}
                items={[
                  {
                    id: 'settings-nav',
                    label: 'Profile & Organization Settings',
                    icon: <Settings className="h-4 w-4" />,
                    onSelect: () => onNavigate('/settings'),
                  },
                  {
                    id: 'invite-nav',
                    label: 'Accept Invitation',
                    icon: <MailCheck className="h-4 w-4" />,
                    onSelect: () => onNavigate('/accept-invite'),
                  },
                  {
                    id: 'signout',
                    label: 'Sign Out',
                    icon: <LogOut className="h-4 w-4" />,
                    onSelect: () => void signOut().then(() => onNavigate('/login')),
                  },
                ]}
                trigger={
                  <button
                    type="button"
                    aria-label="User profile menu"
                    className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200/85 bg-white/75 px-2.5 text-xs font-medium text-slate-700 hover:bg-white dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:bg-slate-900"
                  >
                    <UserCircle2 className="h-4 w-4 text-brand-600 dark:text-brand-400" />
                    <span className="hidden md:inline max-w-[120px] truncate">{displayName}</span>
                    {activeMembership && (
                      <Badge variant="emerald" className="hidden xl:inline-flex px-1.5 py-0 text-[10px]">
                        {activeMembership.roleCode}
                      </Badge>
                    )}
                  </button>
                }
              />
            </>
          }
        />

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
