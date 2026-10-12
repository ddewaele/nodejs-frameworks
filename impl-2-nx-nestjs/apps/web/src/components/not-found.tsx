import { Link } from '@tanstack/react-router';
import { Card, linkButton } from './ui';

/** The one page for "does not exist" and "not yours": the two must be indistinguishable. */
export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-md" data-testid="not-found">
      <Card className="text-center">
        <h1 className="text-xl font-semibold">Page not found</h1>
        <p className="mt-2 text-sm text-muted">
          It may have moved, or you may not have access to it.
        </p>
        <Link to="/" className={linkButton({ variant: 'outline' }, 'mt-4')}>
          Back to start
        </Link>
      </Card>
    </div>
  );
}
