import {
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';
import {
  AcceptInviteRouteView,
  DashboardRouteView,
  LoginRouteView,
  OnboardingRouteView,
  ResetPasswordRouteView,
  RootLayout,
} from '@/components/layout/RouteWrappers';
import { AttendanceRecordsPage } from '@/pages/AttendanceRecordsPage';
import { DevicesPage } from '@/pages/DevicesPage';
import { EmployeesPage } from '@/pages/EmployeesPage';
import { IntegrationsPage } from '@/pages/IntegrationsPage';
import { IntelligencePage } from '@/pages/IntelligencePage';
import { LiveAttendancePage } from '@/pages/LiveAttendancePage';
import { PayrollPage } from '@/pages/PayrollPage';
import { PlatformConsolePage } from '@/pages/PlatformConsolePage';
import { ReportsPage } from '@/pages/ReportsPage';
import { SelfServicePage } from '@/pages/SelfServicePage';
import { SettingsPage } from '@/pages/SettingsPage';
import { ShiftsPage } from '@/pages/ShiftsPage';
import { WorkforceLeavePage } from '@/pages/WorkforceLeavePage';
import { MobilePage } from '@/pages/MobilePage';

const rootRoute = createRootRoute({
  component: RootLayout,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/dashboard' });
  },
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: LoginRouteView,
});

const loginSlugRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login/$slug',
  component: LoginRouteView,
});

const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reset-password',
  component: ResetPasswordRouteView,
});

const acceptInviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/accept-invite',
  component: AcceptInviteRouteView,
});

const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding',
  component: OnboardingRouteView,
});

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/dashboard',
  component: DashboardRouteView,
});

const employeesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/employees',
  component: EmployeesPage,
});

const devicesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/devices',
  component: DevicesPage,
});

const liveAttendanceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/live-attendance',
  component: LiveAttendancePage,
});

const attendanceRecordsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/attendance-records',
  component: AttendanceRecordsPage,
});

const shiftsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/shifts',
  component: ShiftsPage,
});

const leaveOvertimeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/leave-overtime',
  component: WorkforceLeavePage,
});

const selfServiceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/self-service',
  component: SelfServicePage,
});

const reportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reports',
  component: ReportsPage,
});

const payrollRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/payroll',
  component: PayrollPage,
});

const integrationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/integrations',
  component: IntegrationsPage,
});

const intelligenceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/intelligence',
  component: IntelligencePage,
});

const platformRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/platform',
  component: PlatformConsolePage,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage,
});

const mobileRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/mobile',
  component: MobilePage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  loginSlugRoute,
  resetPasswordRoute,
  acceptInviteRoute,
  onboardingRoute,
  dashboardRoute,
  employeesRoute,
  devicesRoute,
  liveAttendanceRoute,
  attendanceRecordsRoute,
  shiftsRoute,
  leaveOvertimeRoute,
  selfServiceRoute,
  payrollRoute,
  reportsRoute,
  integrationsRoute,
  intelligenceRoute,
  platformRoute,
  settingsRoute,
  mobileRoute,
]);

export function createTimeOSRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    ...(history ? { history } : {}),
  });
}

export const router = createTimeOSRouter();

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
