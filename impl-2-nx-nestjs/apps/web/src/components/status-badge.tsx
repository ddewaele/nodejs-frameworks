import { cn } from '../lib/cn';

const TONE: Record<string, string> = {
  draft: 'bg-bg text-muted border-border',
  submitted: 'bg-warn-bg border-border',
  approved: 'bg-ok-bg text-ok border-ok/30',
  rejected: 'bg-danger-bg text-danger border-danger/30',
  reimbursed: 'bg-ok-bg text-ok border-ok/30',
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      data-testid="expense-status"
      data-status={status}
      className={cn(
        'inline-block rounded-full border px-2 py-0.5 text-xs font-medium capitalize',
        TONE[status],
      )}
    >
      {status}
    </span>
  );
}
