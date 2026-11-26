import { Injectable } from '@nestjs/common';
import type { Json, TypedSupabaseClient } from '@timeos/database';
import { AppError, type AuditLogEntry } from '@timeos/shared';

export interface LogActionParams {
  organizationId: string;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  async logAction(supabase: TypedSupabaseClient, params: LogActionParams): Promise<void> {
    const { error } = await supabase.from('audit_logs').insert({
      organization_id: params.organizationId,
      actor_user_id: params.actorUserId || null,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      metadata: (params.metadata ?? {}) as Json,
    });

    if (error) {
      throw new AppError(`Failed to write audit log: ${error.message}`, 'AUDIT_LOG_ERROR', 500);
    }
  }

  async listLogs(
    supabase: TypedSupabaseClient,
    organizationId: string,
    page: number,
    limit: number,
  ): Promise<{ items: AuditLogEntry[]; total: number; page: number; limit: number }> {
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { data, error, count } = await supabase
      .from('audit_logs')
      .select('id, organization_id, actor_user_id, action, entity_type, entity_id, metadata, created_at', {
        count: 'exact',
      })
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      throw new AppError(`Failed to fetch audit logs: ${error.message}`, 'AUDIT_LOG_ERROR', 500);
    }

    const items: AuditLogEntry[] = (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      actorUserId: row.actor_user_id,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      metadata:
        row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
          ? (row.metadata as Record<string, unknown>)
          : {},
      createdAt: new Date(row.created_at),
    }));

    return {
      items,
      total: count ?? items.length,
      page,
      limit,
    };
  }
}
