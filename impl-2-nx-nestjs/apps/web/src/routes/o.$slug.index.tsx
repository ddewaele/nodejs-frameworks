import { createFileRoute } from '@tanstack/react-router';
import { Card } from '../components/ui';

export const Route = createFileRoute('/o/$slug/')({ component: Overview });

function Overview() {
  return (
    <Card data-testid="org-home">
      <p className="text-sm text-muted">
        Expenses and approvals will appear here.
      </p>
    </Card>
  );
}
