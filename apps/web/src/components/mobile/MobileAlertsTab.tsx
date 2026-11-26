import { Bell, Check, Megaphone } from 'lucide-react';
import type { AnnouncementRecord, MobileNotificationRecord } from '@timeos/shared';
import { Badge, Button, EmptyState, GlassPanel } from '@timeos/ui';

export interface MobileAlertsTabProps {
  notifications: MobileNotificationRecord[];
  announcements: AnnouncementRecord[];
  onMarkRead: (id: string) => Promise<void>;
}

export function MobileAlertsTab({
  notifications,
  announcements,
  onMarkRead,
}: MobileAlertsTabProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <GlassPanel
        title={`Mobile Notifications (${notifications.length})`}
        description="Geofence verifications, clock confirmations, and mobile status notices."
      >
        {notifications.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-5 w-5" />}
            title="No notifications"
            description="Geofence and clock events appear here automatically."
          />
        ) : (
          <div className="space-y-2 text-xs">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`rounded-xl border p-3 ${
                  n.isRead
                    ? 'border-slate-200/75 bg-white/60 dark:border-white/10 dark:bg-slate-900/50'
                    : 'border-brand-400/50 bg-brand-50/70 dark:border-brand-700/60 dark:bg-brand-950/30'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {n.title}
                      </span>
                      <Badge variant="outline">{n.category}</Badge>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">{n.body}</p>
                    <p className="mt-1 font-mono text-[10px] text-slate-400">
                      {new Date(n.createdAt).toLocaleString()}
                    </p>
                  </div>
                  {!n.isRead && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void onMarkRead(n.id)}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Mark Read
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassPanel>

      <GlassPanel
        title={`Company Announcements (${announcements.length})`}
        description="Organization and branch notices published for mobile & ESS staff."
      >
        {announcements.length === 0 ? (
          <EmptyState
            icon={<Megaphone className="h-5 w-5" />}
            title="No active announcements"
            description="Published HR announcements appear here."
          />
        ) : (
          <div className="space-y-2 text-xs">
            {announcements.map((ann) => (
              <div
                key={ann.id}
                className="rounded-xl border border-slate-200/75 bg-white/60 p-3 dark:border-white/10 dark:bg-slate-900/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">{ann.title}</span>
                  <Badge
                    variant={
                      ann.priority === 'urgent'
                        ? 'red'
                        : ann.priority === 'important'
                          ? 'amber'
                          : 'outline'
                    }
                  >
                    {ann.priority}
                  </Badge>
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-300">{ann.body}</p>
                <p className="mt-1 font-mono text-[10px] text-slate-400">
                  Published {new Date(ann.publishedAt).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        )}
      </GlassPanel>
    </div>
  );
}
