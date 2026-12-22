import { useContext, useId, type ReactNode } from 'react';
import { NotificationsContext, useNotifications } from '../../hooks/useNotifications';
import { navigate } from '../../utils/navigation';
import { notificationKind, notificationPath } from '../../utils/notificationPath';
import { Icon } from '../ui/Icon';

const icons: Record<string, string> = {
  APPLICATION_SHORTLISTED: 'playlist_add_check',
  APPLICATION_ACCEPTED: 'check_circle',
  APPLICATION_REJECTED: 'cancel',
  COMPANY_INVITATION_CREATED: 'mail',
  COMPANY_MEMBER_REMOVED: 'person_remove',
  NEW_APPLICATION: 'description',
  NEW_MESSAGE: 'chat_bubble_outline',
  INTERVIEW_SCHEDULED: 'event_available',
  INTERVIEW_UPDATED: 'edit_calendar',
};

function timeAgo(date: string) {
  const minutes = Math.floor((Date.now() - Date.parse(date)) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return minutes + 'm ago';
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h ago';
  return Math.floor(minutes / 1440) + 'd ago';
}

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const notifications = useNotifications();
  return <NotificationsContext value={notifications}>{children}</NotificationsContext>;
}

export function NotificationsMenu({ outlined = false }: { outlined?: boolean }) {
  const panelId = useId();
  const notifications = useContext(NotificationsContext);
  if (!notifications) throw new Error('NotificationsMenu needs NotificationsProvider.');

  const { items, unreadCount, markAsRead, error, loading, load, nextCursor, clearAll, clearing } = notifications;

  return (
    <>
      <button
        type="button"
        popoverTarget={panelId}
        aria-label="Notifications"
        className={`relative flex size-10 items-center justify-center rounded-full text-secondary transition-colors hover:bg-surface hover:text-on-surface ${outlined ? 'border border-outline-variant/40' : ''}`}
      >
        <Icon name="notifications" className="text-[22px]" />
        {unreadCount > 0 && (
          <span aria-hidden="true" className="absolute right-2 top-2 size-2 rounded-full bg-red-500" />
        )}
      </button>

      <div
        id={panelId}
        popover="auto"
        onToggle={event => { if (event.newState === 'open') void load(); }}
        role="dialog"
        aria-labelledby={panelId + '-title'}
        className="fixed inset-auto right-4 top-18 m-0 max-h-[75dvh] w-[calc(100vw-2rem)] max-w-[380px] overflow-y-auto rounded-2xl border border-outline-variant/50 bg-white text-[#10131a] shadow-[0_12px_32px_rgba(16,19,26,0.10)] sm:right-6"
      >
        <div className="sticky top-0 flex items-center gap-2 border-b border-surface-container bg-white px-4 py-3.5">
          <h2 id={panelId + '-title'} className="text-[15px] font-bold">Notifications</h2>
          {unreadCount > 0 && (
            <span className="rounded-full bg-primary-container px-2 py-0.5 text-[11px] font-bold">
              {unreadCount} new
            </span>
          )}
          <button
            type="button"
            popoverTarget={panelId}
            popoverTargetAction="hide"
            aria-label="Close notifications"
            className="ml-auto flex size-7 items-center justify-center rounded-lg text-secondary hover:bg-surface-container-low"
          >
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>

        <div className="divide-y divide-surface-container">
          {items.map(item => (
            <button
              key={item.id}
              type="button"
              popoverTarget={panelId}
              popoverTargetAction="hide"
              onClick={() => {
                if (!item.readAt) void markAsRead(item.id);
                const path = notificationPath(item, notifications.role);
                if (path) navigate(path);
              }}
              className="flex w-full items-start gap-3 px-4 py-3 text-left text-[13px] transition-colors hover:bg-surface"
            >
              <span aria-hidden="true" className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-container-low">
                <Icon name={icons[notificationKind(item.type)] ?? 'notifications'} className="text-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="font-semibold">{item.title}</span>
                  <span className="ml-auto shrink-0 text-[11px] text-[#606a7b]">{timeAgo(item.createdAt)}</span>
                  {!item.readAt && (
                    <span className="size-2 shrink-0 rounded-full bg-[#10131a]">
                      <span className="sr-only">Unread</span>
                    </span>
                  )}
                </span>
                <span className="mt-0.5 line-clamp-2 leading-snug text-[#606a7b]">{item.body}</span>
              </span>
            </button>
          ))}
          {loading && <p role="status" className="p-4 text-sm">Loading notifications...</p>}
          {!loading && error && (
            <p role="alert" className="p-4 text-sm">
              {error} <button type="button" className="font-semibold underline" onClick={() => load()}>Retry</button>
            </p>
          )}
          {!loading && !clearing && nextCursor && (
            <button type="button" className="w-full p-3 text-sm font-semibold hover:bg-surface" onClick={() => load(nextCursor)}>Load more</button>
          )}
          {!loading && !error && items.length === 0 && (
            <div className="px-5 py-6 text-center text-[#606a7b]">
              <Icon name="notifications_none" className="text-[20px]" />
              <p className="text-[13px] font-semibold text-[#10131a]">No notifications yet</p>
              <p className="text-xs">New updates will appear here.</p>
            </div>
          )}
        </div>
        {items.length > 0 && (
          <div className="sticky bottom-0 border-t border-surface-container bg-white px-4 py-3">
            {notifications.clearFailed && (
              <p role="alert" className="mb-2 text-center text-xs text-red-700">Could not clear notifications. Please try again.</p>
            )}
            <button
              type="button"
              disabled={clearing}
              onClick={clearAll}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-surface-container-low px-4 py-2.5 text-[13px] font-semibold transition-colors hover:bg-primary-container disabled:opacity-60"
            >
              <Icon name="clear_all" className="text-[18px]" />
              {clearing ? 'Clearing...' : 'Clear notifications'}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
