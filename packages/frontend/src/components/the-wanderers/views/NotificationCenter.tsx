"use client";

import { Bell, ChevronRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ToastTarget } from "../logic/gameplayTypes";
import {
  formatNotificationAge,
  getNotificationTargetLabel,
  type NotificationRecord,
} from "../logic/notifications";
import styles from "./NotificationCenter.module.scss";

interface NotificationCenterProps {
  activeToasts: readonly NotificationRecord[];
  history: readonly NotificationRecord[];
  isOpen: boolean;
  onClearHistory: () => void;
  onClose: () => void;
  onDismissToast: (id: string) => void;
  onSelectNotification: (target: ToastTarget, notificationId: string) => void;
  onToggleOpen: () => void;
  unreadCount: number;
}

/**
 * Top-right notification bell, expandable history popover, and compact live
 * toast stack. Clicking a notification with a Journal target opens the
 * matching Character / Weapons / Boosts / Pack tab and highlights the item.
 * @param props - Active toasts, history log, open state, and interaction handlers
 * @returns Top-right notification cluster UI
 */
export function NotificationCenter({
  activeToasts,
  history,
  isOpen,
  onClearHistory,
  onClose,
  onDismissToast,
  onSelectNotification,
  onToggleOpen,
  unreadCount,
}: NotificationCenterProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!isOpen) return;
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(interval);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isOpen, onClose]);

  const unreadLabel = unreadCount > 9 ? "9+" : String(unreadCount);

  const showLiveToasts = !isOpen && activeToasts.length > 0;

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : "Notifications"
        }
        className={styles.bellButton}
        onClick={onToggleOpen}
        title="Notifications"
        type="button"
      >
        <Bell aria-hidden="true" size={18} strokeWidth={2.5} />
        {unreadCount > 0 ? (
          <span aria-hidden="true" className={styles.unreadBadge}>
            {unreadLabel}
          </span>
        ) : null}
      </button>

      {isOpen ? (
        <section
          aria-label="Notification history"
          className={styles.popover}
          role="dialog"
        >
          <header className={styles.popoverHeader}>
            <div className={styles.popoverTitleGroup}>
              <h2 className={styles.popoverTitle}>Notifications</h2>
              {history.length > 0 ? (
                <span className={styles.popoverCount}>{history.length}</span>
              ) : null}
            </div>
            <div className={styles.popoverHeaderActions}>
              {history.length > 0 ? (
                <button
                  className={styles.clearButton}
                  onClick={onClearHistory}
                  type="button"
                >
                  Clear
                </button>
              ) : null}
              <button
                aria-label="Close notifications"
                className={styles.closeButton}
                onClick={onClose}
                type="button"
              >
                <X aria-hidden="true" size={14} strokeWidth={2.5} />
              </button>
            </div>
          </header>

          <div className={styles.list}>
            {history.length === 0 ? (
              <p className={styles.emptyState}>
                No notifications yet. Pickups, level-ups, and discoveries will
                appear here.
              </p>
            ) : (
              history.map((entry) => {
                const target = entry.target;
                const targetLabel = getNotificationTargetLabel(target);
                if (target) {
                  return (
                    <button
                      className={`${styles.historyItem} ${styles.historyItemClickable}`}
                      key={entry.id}
                      onClick={() => onSelectNotification(target, entry.id)}
                      style={{ borderLeftColor: entry.accentColor }}
                      type="button"
                    >
                      <div className={styles.toastHeader}>
                        <strong className={styles.toastTitle}>
                          {entry.title}
                        </strong>
                        {targetLabel ? (
                          <span className={styles.targetPill}>
                            {targetLabel}
                            <ChevronRight aria-hidden="true" size={11} />
                          </span>
                        ) : null}
                      </div>
                      <span className={styles.toastBody}>{entry.body}</span>
                      <div className={styles.historyMeta}>
                        <span className={styles.historyAge}>
                          {formatNotificationAge(entry.createdAt, now)}
                        </span>
                      </div>
                    </button>
                  );
                }
                return (
                  <div
                    className={styles.historyItem}
                    key={entry.id}
                    style={{ borderLeftColor: entry.accentColor }}
                  >
                    <div className={styles.toastHeader}>
                      <strong className={styles.toastTitle}>
                        {entry.title}
                      </strong>
                    </div>
                    <span className={styles.toastBody}>{entry.body}</span>
                    <div className={styles.historyMeta}>
                      <span className={styles.historyAge}>
                        {formatNotificationAge(entry.createdAt, now)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      ) : null}

      {showLiveToasts ? (
        <div aria-live="polite" className={styles.toastStack}>
          {activeToasts.map((entry) => {
            const target = entry.target;
            const targetLabel = getNotificationTargetLabel(target);
            if (target) {
              return (
                <button
                  className={`${styles.toastCard} ${styles.toastCardClickable}`}
                  key={entry.id}
                  onClick={() => onSelectNotification(target, entry.id)}
                  style={{ borderLeftColor: entry.accentColor }}
                  type="button"
                >
                  <div className={styles.toastHeader}>
                    <strong className={styles.toastTitle}>{entry.title}</strong>
                    {targetLabel ? (
                      <span className={styles.targetPill}>
                        {targetLabel}
                        <ChevronRight aria-hidden="true" size={11} />
                      </span>
                    ) : null}
                  </div>
                  <span className={styles.toastBody}>{entry.body}</span>
                </button>
              );
            }
            return (
              <button
                aria-label={`Dismiss ${entry.title}`}
                className={styles.toastCard}
                key={entry.id}
                onClick={() => onDismissToast(entry.id)}
                style={{ borderLeftColor: entry.accentColor }}
                type="button"
              >
                <div className={styles.toastHeader}>
                  <strong className={styles.toastTitle}>{entry.title}</strong>
                </div>
                <span className={styles.toastBody}>{entry.body}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
