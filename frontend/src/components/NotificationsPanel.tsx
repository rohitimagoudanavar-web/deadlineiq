import { Bell, CheckCheck, Check } from "lucide-react";
import { formatDateTimeIST, type NotificationItem } from "../api";

interface NotificationsPanelProps {
  notifications: NotificationItem[];
  onMarkRead: (id: number) => void;
  onMarkAllRead: () => void;
}

export default function NotificationsPanel({
  notifications,
  onMarkRead,
  onMarkAllRead,
}: NotificationsPanelProps) {
  const unread = notifications.filter((n) => !n.isRead).length;

  return (
    <section className="as-page">
      <div className="as-heading">
        <div>
          <div className="cv-kicker">
            <Bell size={14} /> ACTIVITY & UPDATES
          </div>
          <h1>
            Your <span>notifications.</span>
          </h1>
          <p>
            {unread > 0
              ? `You have ${unread} unread update${unread === 1 ? "" : "s"}.`
              : "You are all caught up on academic updates."}
          </p>
        </div>

        {unread > 0 && (
          <button className="pt-btn pt-btn-secondary" onClick={onMarkAllRead}>
            <CheckCheck size={16} /> Mark all as read
          </button>
        )}
      </div>

      <div className="pt-card">
        {notifications.length === 0 ? (
          <div className="pt-empty">
            <Bell size={32} color="#a994ff" />
            <strong>No notifications yet</strong>
            <span>
              Assignment updates and submission status changes will appear here.
            </span>
          </div>
        ) : (
          notifications.map((item) => (
            <article
              key={item.id}
              className={`pt-notif-item ${item.isRead ? "" : "unread"}`}
            >
              <div>
                <strong>{item.title}</strong>
                <p>{item.message}</p>
                <small>{formatDateTimeIST(item.createdAt)}</small>
              </div>

              {!item.isRead && (
                <button
                  className="pt-btn pt-btn-secondary pt-btn-sm"
                  onClick={() => onMarkRead(item.id)}
                >
                  <Check size={14} /> Mark read
                </button>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}
