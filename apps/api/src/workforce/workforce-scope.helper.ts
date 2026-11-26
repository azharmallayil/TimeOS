import type { TypedSupabaseClient } from '@timeos/database';
import { ForbiddenError, type AuthContext } from '@timeos/shared';

export function hasFullHrVisibility(authContext: AuthContext): boolean {
  const perms = new Set(authContext.permissions);
  return (
    perms.has('attendance.approve') ||
    perms.has('employees.manage') ||
    perms.has('workflows.manage') ||
    (perms.has('attendance.read') && perms.has('employees.read'))
  );
}

export function hasHrAdminPermission(authContext: AuthContext): boolean {
  const perms = new Set(authContext.permissions);
  return (
    perms.has('employees.manage') ||
    perms.has('workflows.manage') ||
    perms.has('organizations.manage')
  );
}

export function assertBranchAccess(
  authContext: AuthContext,
  branchId: string | null | undefined,
): void {
  const membership = authContext.activeMembership;
  if (!membership || membership.branchScopeMode !== 'assigned') return;
  if (!branchId || !membership.branchIds.includes(branchId)) {
    throw new ForbiddenError('Access denied for the specified branch scope');
  }
}

export function enumerateDateRange(startDate: string, endDate: string): string[] {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const startMs = Date.UTC(sy ?? 1970, (sm ?? 1) - 1, sd ?? 1);
  const endMs = Date.UTC(ey ?? 1970, (em ?? 1) - 1, ed ?? 1);
  if (endMs < startMs) return [];

  const totalDays = Math.min(90, Math.round((endMs - startMs) / 86_400_000) + 1);
  const dates: string[] = [];
  for (let i = 0; i < totalDays; i += 1) {
    dates.push(new Date(startMs + i * 86_400_000).toISOString().slice(0, 10));
  }
  return dates;
}

export function diffIsoDays(fromDate: string, toDate: string): number {
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  const fromMs = Date.UTC(fy ?? 1970, (fm ?? 1) - 1, fd ?? 1);
  const toMs = Date.UTC(ty ?? 1970, (tm ?? 1) - 1, td ?? 1);
  return Math.round((toMs - fromMs) / 86_400_000);
}

export interface WorkflowMeta {
  workflowId: string | null;
  totalSteps: number;
}

export async function resolveApprovalWorkflow(
  supabase: TypedSupabaseClient,
  organizationId: string,
  entityType: 'leave' | 'overtime' | 'shift_swap',
  branchId: string | null,
  departmentId: string | null,
): Promise<WorkflowMeta> {
  const { data: workflows } = await supabase
    .from('approval_workflows')
    .select('id, branch_id, department_id')
    .eq('organization_id', organizationId)
    .eq('entity_type', entityType)
    .eq('is_active', true);

  if (!workflows || workflows.length === 0) {
    return { workflowId: null, totalSteps: 1 };
  }

  const matched =
    workflows.find((w) => w.branch_id === branchId && w.department_id === departmentId) ??
    workflows.find((w) => w.branch_id === branchId && !w.department_id) ??
    workflows.find((w) => !w.branch_id && !w.department_id) ??
    workflows[0];

  if (!matched) return { workflowId: null, totalSteps: 1 };

  const { data: steps } = await supabase
    .from('approval_steps')
    .select('id, step_order')
    .eq('workflow_id', matched.id)
    .order('step_order', { ascending: true });

  return {
    workflowId: matched.id,
    totalSteps: steps && steps.length > 0 ? steps.length : 1,
  };
}
