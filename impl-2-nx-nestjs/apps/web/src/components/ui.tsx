import { cva, type VariantProps } from 'class-variance-authority';
import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  LabelHTMLAttributes,
  SelectHTMLAttributes,
} from 'react';
import { cn } from '../lib/cn';

// shadcn/ui-style primitives: copied-in, owned by the repo, styled with Tailwind tokens.

const button = cva(
  'inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-fg hover:opacity-90',
        outline: 'border border-border bg-surface hover:bg-bg',
        ghost: 'hover:bg-bg',
      },
      size: { md: 'h-9 px-4', sm: 'h-8 px-3' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export function Button({
  className,
  variant,
  size,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>) {
  return (
    <button className={cn(button({ variant, size }), className)} {...props} />
  );
}

/** Same look as `Button`, for navigation that must be a real link. */
export const linkButton = (
  opts: VariantProps<typeof button> = {},
  className?: string,
): string => cn(button(opts), className);

const field =
  'h-9 w-full rounded-md border border-border bg-surface px-3 text-sm placeholder:text-muted focus-visible:outline-2 focus-visible:outline-primary';

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(field, className)} {...props} />;
}

export function Select({
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(field, className)} {...props} />;
}

export function Label({
  className,
  ...props
}: LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn('mb-1 block text-sm font-medium', className)}
      {...props}
    />
  );
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-lg border border-border bg-surface p-6 shadow-sm',
        className,
      )}
      {...props}
    />
  );
}

const alert = cva('rounded-md border px-3 py-2 text-sm', {
  variants: {
    tone: {
      error: 'border-danger/30 bg-danger-bg text-danger',
      success: 'border-ok/30 bg-ok-bg text-ok',
      warning: 'border-border bg-warn-bg',
    },
  },
  defaultVariants: { tone: 'error' },
});

export function Alert({
  className,
  tone,
  ...props
}: HTMLAttributes<HTMLDivElement> & VariantProps<typeof alert>) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(alert({ tone }), className)}
      {...props}
    />
  );
}

export function FieldError({ message }: { message: string | undefined }) {
  return message ? <p className="mt-1 text-sm text-danger">{message}</p> : null;
}

export function PageTitle({
  children,
  sub,
}: {
  children: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight">{children}</h1>
      {sub ? <p className="mt-1 text-sm text-muted">{sub}</p> : null}
    </div>
  );
}
