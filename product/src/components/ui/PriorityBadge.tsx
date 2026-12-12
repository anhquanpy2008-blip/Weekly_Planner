import React from 'react';
import type { Priority, TaskStatus } from '@/domain/types';

const PRIORITY_META: Record<Priority, { label: string; color: string }> = {
  urgent: { label: 'Khẩn cấp', color: 'var(--wf-danger)' },
  high: { label: 'Cao', color: 'var(--wf-warning)' },
  medium: { label: 'Trung bình', color: 'var(--wf-primary)' },
  low: { label: 'Thấp', color: 'var(--wf-success)' },
  none: { label: 'Không', color: 'var(--wf-muted)' },
};

export const PRIORITY_OPTIONS: { value: Priority; label: string }[] = [
  { value: 'urgent', label: 'Khẩn cấp' },
  { value: 'high', label: 'Cao' },
  { value: 'medium', label: 'Trung bình' },
  { value: 'low', label: 'Thấp' },
  { value: 'none', label: 'Không ưu tiên' },
];

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'Cần làm',
  in_progress: 'Đang thực hiện',
  done: 'Đã xong',
};

export const PriorityBadge: React.FC<{ priority: Priority; compact?: boolean }> = ({
  priority,
  compact = false,
}) => {
  const meta = PRIORITY_META[priority] ?? PRIORITY_META.none;
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
      style={{ color: 'var(--wf-text)' }}
    >
      <span
        className="w-2 h-2 rounded-full shrink-0"
        style={{ backgroundColor: meta.color }}
        aria-hidden="true"
      />
      {!compact && <span>{meta.label}</span>}
      {compact && <span className="sr-only">{meta.label}</span>}
    </span>
  );
};
