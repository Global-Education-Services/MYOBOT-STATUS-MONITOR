import React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border bg-card text-card-foreground shadow-sm transition-colors',
        className
      )}
    >
      {children}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    UP: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
    SUCCESS: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
    RESOLVED: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
    VERIFIED: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
    SENT: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
    DOWN: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    FAILED: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    CRITICAL: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    SSL_ERROR: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    TIMEOUT: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    STATUS_MISMATCH: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    KEYWORD_MISMATCH: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    SSRF_BLOCKED: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    DEGRADED: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
    INVESTIGATING: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
    IDENTIFIED: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
    MONITORING: 'bg-sky-500/15 text-sky-500 border-sky-500/30',
    MAINTENANCE: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
    PAUSED: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
    UNVERIFIABLE: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        styles[status] || 'bg-secondary text-secondary-foreground border-border'
      )}
    >
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          status === 'UP' || status === 'SUCCESS' || status === 'RESOLVED'
            ? 'bg-emerald-500'
            : status === 'DOWN' || status === 'FAILED' || status === 'CRITICAL'
              ? 'bg-rose-500'
              : status === 'DEGRADED' || status === 'INVESTIGATING'
                ? 'bg-amber-500'
                : status === 'MAINTENANCE'
                  ? 'bg-indigo-400'
                  : 'bg-slate-400'
        )}
      />
      {status}
    </span>
  );
}

export function Button({
  className,
  variant = 'primary',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'destructive' | 'ghost';
}) {
  const variants: Record<string, string> = {
    primary: 'bg-primary text-primary-foreground hover:opacity-90',
    secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
    outline: 'border bg-transparent hover:bg-accent text-foreground',
    destructive: 'bg-destructive text-destructive-foreground hover:opacity-90',
    ghost: 'hover:bg-accent text-foreground',
  };

  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-all disabled:opacity-50 disabled:pointer-events-none',
        variants[variant],
        className
      )}
      {...props}
    />
  );
}
