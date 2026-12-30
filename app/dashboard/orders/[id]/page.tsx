'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronLeft,
  Copy,
  MapPin,
  MessageCircle,
  Phone,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { StatusPill } from '@/components/orders/status-pill';
import {
  getOrder,
  getOrderTexts,
  productSummary,
  STATUS_LABEL,
  STATUS_NEXT,
  updateOrderStatus,
  type OrderStatus,
  type OrderReferrer,
  type OrderText,
} from '@/lib/orders-api';
import { formatCedi, parseApiError } from '@/lib/format';
import { cn } from '@/lib/utils';

const PUBLIC_SITE =
  process.env.NEXT_PUBLIC_SITE_URL ?? 'https://cashondeliverygh.com';

// The one forward step from each status, keyed by the status it leads to.
const STEP_COPY: Partial<Record<OrderStatus, { label: string; help: string }>> = {
  CONFIRMED: {
    label: 'Confirm order',
    help: 'Call or WhatsApp the customer, then confirm.',
  },
  DISPATCHED: {
    label: 'Mark as dispatched',
    help: 'Hand the parcel to the rider, then mark it dispatched.',
  },
  DELIVERED: {
    label: 'Mark as delivered',
    help: 'Mark it delivered once the customer has paid.',
  },
};

// wa.me needs the international number without "+". Older orders hold "0241234567"; null when it is neither form.
function whatsappNumber(phone: string): string | null {
  const p = phone.replace(/[\s-]/g, '');
  const m = /^(?:0|\+?233)(\d{9})$/.exec(p);
  if (m) return `233${m[1]}`;
  return /^\+[1-9]\d{7,14}$/.test(p) ? p.slice(1) : null;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GH', { dateStyle: 'medium', timeStyle: 'short' });

// No year: the Texts rows have to fit a phone.
const shortWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-GH', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

const TEXT_KIND: Record<OrderText['kind'], string> = {
  CUSTOMER: 'Customer',
  ADMIN: 'Staff',
  REVIEW: 'Customer',
};

const TEXT_STATUS: Record<OrderText['status'], string> = {
  SCHEDULED: 'Scheduled',
  SENT: 'Sent',
  DELIVERED: 'Delivered',
  FAILED: 'Failed',
  UNCONFIRMED: 'Not confirmed',
};

function textsSummary(texts: OrderText[]): string {
  const count = (...s: OrderText['status'][]) => texts.filter((t) => s.includes(t.status)).length;
  const parts = [
    [count('SENT', 'DELIVERED'), 'sent'],
    [count('SCHEDULED'), 'scheduled'],
    [count('FAILED'), 'failed'],
    [count('UNCONFIRMED'), 'not confirmed'],
  ];
  return parts.filter(([n]) => n).map((p) => p.join(' ')).join(', ') || 'No texts recorded';
}

export default function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const qc = useQueryClient();
  const [confirmStatus, setConfirmStatus] = useState<OrderStatus | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['order', id],
    queryFn: () => getOrder(id),
  });

  const texts = useQuery({
    queryKey: ['order-texts', id],
    queryFn: () => getOrderTexts(id),
  });

  const updateStatus = useMutation({
    mutationFn: (status: OrderStatus) => updateOrderStatus(id, status),
    onSuccess: (updated) => {
      qc.setQueryData(['order', id], updated);
      qc.invalidateQueries({ queryKey: ['orders'] });
      // Texts go out after the response: mark stale now, refetch once they should exist,
      // and again after the server's 10 s limit for a slow one.
      const queryKey = ['order-texts', id];
      void qc.invalidateQueries({ queryKey, refetchType: 'none' });
      for (const ms of [3000, 12_000]) {
        setTimeout(() => void qc.invalidateQueries({ queryKey }), ms);
      }
      toast.success(`Marked ${STATUS_LABEL[updated.status]}`);
    },
    onError: (err) => toast.error(parseApiError(err, 'Update failed')),
  });

  function copy(text: string, label: string) {
    void navigator.clipboard?.writeText(text).then(
      () => toast.success(`${label} copied`),
      () => toast.error('Could not copy'),
    );
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return <p className="text-sm text-destructive">{parseApiError(error)}</p>;
  }

  const items = data.items ?? [];
  const units = items.reduce((n, it) => n + it.quantity, 0);
  const next = STATUS_NEXT[data.status].find((s) => s !== 'CANCELLED');
  const step = next && STEP_COPY[next];
  const canCancel = STATUS_NEXT[data.status].includes('CANCELLED');
  const address = `${data.deliveryAddress}, ${data.city}, ${data.region}`;
  const attributed = hasAttribution(data.referrer);
  const changed = data.status !== 'PENDING';

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* ============== BACK + RECEIPT LINK ============== */}
      <div className="reveal flex items-center justify-between gap-2">
        <Link
          href="/dashboard/orders"
          className={cn(
            buttonVariants({ variant: 'ghost', size: 'sm' }),
            '-ml-2 text-muted-foreground hover:text-foreground',
          )}
        >
          <ChevronLeft className="mr-1 size-4" />
          Orders
        </Link>
        <Button
          variant="outline"
          size="sm"
          onClick={() => copy(`${PUBLIC_SITE}/r/${data.code}`, 'Receipt link')}
        >
          <Copy />
          Copy receipt link
        </Button>
      </div>

      {/* ============== HEADER ============== */}
      <header className="reveal space-y-2" style={{ animationDelay: '40ms' }}>
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
          #{data.code}
        </h1>
        <p className="break-words text-lg font-medium text-foreground">
          {productSummary(data)}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusPill status={data.status} size="md" />
          <span className="text-sm text-muted-foreground">{when(data.createdAt)}</span>
        </div>
      </header>

      {/* ============== NEXT STEP ============== */}
      <section className="reveal" style={{ animationDelay: '80ms' }}>
        {step ? (
          <>
            <Button
              className="h-12 w-full bg-success text-base text-success-foreground hover:bg-success/90"
              onClick={() => setConfirmStatus(next)}
            >
              {step.label}
            </Button>
            <p className="mt-2 text-center text-sm text-muted-foreground">{step.help}</p>
            {canCancel && (
              <Button
                variant="destructive"
                className="mt-3 h-11 w-full"
                onClick={() => setConfirmStatus('CANCELLED')}
              >
                <XCircle />
                Cancel order
              </Button>
            )}
          </>
        ) : (
          <p
            className={cn(
              'rounded-xl border px-4 py-3 text-sm',
              data.status === 'CANCELLED'
                ? 'border-destructive/30 bg-destructive/8 text-destructive'
                : 'border-border bg-card text-muted-foreground',
            )}
          >
            {data.status === 'CANCELLED'
              ? 'This order was cancelled.'
              : 'Delivered. Nothing is left to do on this order.'}
          </p>
        )}
      </section>

      {/* ============== CUSTOMER ============== */}
      <section
        className="reveal rounded-xl border border-border bg-card p-5"
        style={{ animationDelay: '120ms' }}
      >
        <p className="truncate text-lg font-medium text-foreground">{data.customerName}</p>
        {[data.customerPhone, data.alternatePhone].map((phone, i) => {
          if (!phone) return null;
          const whatsapp = whatsappNumber(phone);
          return (
            <div key={i} className={cn(i > 0 && 'mt-5 border-t border-border-subtle pt-4')}>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {i > 0 && 'Alternate number: '}
                <span className="font-mono">{phone}</span>
              </p>
              <div className={cn('mt-4 grid gap-3', whatsapp && 'grid-cols-2')}>
                <a
                  href={`tel:${phone}`}
                  aria-label={`Call ${phone}`}
                  className={cn(buttonVariants({ variant: 'outline' }), 'h-11')}
                >
                  <Phone />
                  Call
                </a>
                {whatsapp && (
                  <a
                    href={`https://wa.me/${whatsapp}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`WhatsApp ${phone}`}
                    className={cn(
                      buttonVariants({ variant: 'secondary' }),
                      'h-11 bg-success/10 text-success hover:bg-success/20',
                    )}
                  >
                    <MessageCircle />
                    WhatsApp
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* ============== ITEMS + TOTAL ============== */}
      <section
        className="reveal overflow-hidden rounded-xl border border-border bg-card"
        style={{ animationDelay: '160ms' }}
      >
        <ul className="divide-y divide-border-subtle">
          {items.map((it) => (
            <li
              key={it.id}
              className="grid grid-cols-[1fr_auto] items-center gap-4 px-5 py-4"
            >
              <div className="min-w-0">
                <p className="text-[15px] font-medium text-foreground">{it.productName}</p>
                {it.tierLabel && (
                  <p className="mt-0.5 truncate text-xs font-medium uppercase tracking-[0.08em] text-accent">
                    {it.tierLabel}
                  </p>
                )}
                <p className="mt-0.5 text-xs text-muted-foreground">
                  <span className="font-mono">{it.quantity}</span>
                  <span className="mx-1.5 text-border">×</span>
                  <span className="num-display tabular-nums">{formatCedi(it.unitPrice)}</span>
                </p>
              </div>
              <span className="num-display text-lg text-foreground">
                {formatCedi(it.unitPrice * it.quantity)}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex items-end justify-between gap-4 border-t border-border-subtle bg-secondary/40 px-5 py-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Total
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Cash on delivery · {units} item{units === 1 ? '' : 's'}
            </p>
          </div>
          <span className="num-display text-3xl text-foreground">{formatCedi(data.total)}</span>
        </div>
      </section>

      {/* ============== COLLAPSIBLE SECTIONS ============== */}
      <div className="reveal space-y-3" style={{ animationDelay: '200ms' }}>
        <Fold title="Delivery" sub={`${data.city}, ${data.region}`}>
          <div className="flex items-start justify-between gap-3">
            <p className="flex items-start gap-1.5 text-sm leading-relaxed">
              <MapPin className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
              <span className="break-words">{address}</span>
            </p>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => copy(address, 'Address')}
              aria-label="Copy address"
            >
              <Copy className="size-3.5" />
            </Button>
          </div>
        </Fold>

        <Fold title="Details" sub="Email, notes, source">
          <div className="space-y-3 text-sm">
            {data.customerEmail && (
              <a
                href={`mailto:${encodeURIComponent(data.customerEmail).replace('%40', '@')}`}
                className="block break-all hover:text-accent"
              >
                {data.customerEmail}
              </a>
            )}
            {data.notes && (
              <p className="font-display italic leading-relaxed text-foreground">
                &ldquo;{data.notes}&rdquo;
              </p>
            )}
            {attributed && data.referrer && <ReferrerSummary r={data.referrer} />}
            {!data.customerEmail && !data.notes && !attributed && (
              <p className="text-muted-foreground">
                The customer left no email or notes, and no source was recorded.
              </p>
            )}
          </div>
        </Fold>

        <Fold
          title="Texts"
          sub={texts.data ? textsSummary(texts.data) : texts.isError ? 'Could not load' : 'Loading…'}
        >
          {!texts.data ? (
            <p className="text-sm text-muted-foreground">
              {texts.isError ? 'Could not load the texts for this order.' : 'Loading…'}
            </p>
          ) : texts.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">No texts recorded for this order.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {texts.data.map((t) => (
                <li key={t.id}>
                  <div className="flex justify-between gap-4">
                    <span className="min-w-0">
                      {TEXT_KIND[t.kind]} ·{' '}
                      {t.kind === 'REVIEW' ? 'Review request' : STATUS_LABEL[t.orderStatus]}
                    </span>
                    <span className="shrink-0 text-right">
                      <span className={cn('block', t.status === 'FAILED' && 'text-destructive')}>
                        {TEXT_STATUS[t.status]}
                      </span>
                      <span className="block text-muted-foreground">
                        {t.sendAt && new Date(t.sendAt) > new Date() && 'Goes out '}
                        {shortWhen(t.sendAt ?? t.createdAt)}
                      </span>
                    </span>
                  </div>
                  {t.error && (
                    <p
                      className={cn(
                        'mt-1 wrap-anywhere',
                        t.status === 'FAILED' ? 'text-destructive' : 'text-muted-foreground',
                      )}
                    >
                      {t.error}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Fold>

        <Fold title="Activity" sub={changed ? '2 updates' : '1 update'}>
          <ul className="space-y-2 text-sm">
            {changed && (
              <li className="flex justify-between gap-4">
                <span>Now {STATUS_LABEL[data.status].toLowerCase()}</span>
                <span className="text-muted-foreground">{when(data.updatedAt)}</span>
              </li>
            )}
            <li className="flex justify-between gap-4">
              <span>Order placed</span>
              <span className="text-muted-foreground">{when(data.createdAt)}</span>
            </li>
          </ul>
        </Fold>
      </div>

      {/* ============== CONFIRM DIALOG ============== */}
      <Dialog open={!!confirmStatus} onOpenChange={(o) => !o && setConfirmStatus(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-display text-xl tracking-tight">
              Mark as {confirmStatus ? STATUS_LABEL[confirmStatus] : ''}?
            </DialogTitle>
            <DialogDescription>
              The customer gets an SMS{data.customerEmail ? ' and an email' : ''} about
              this change. You cannot undo it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmStatus(null)}>
              Go back
            </Button>
            <Button
              variant={confirmStatus === 'CANCELLED' ? 'destructive' : 'default'}
              disabled={updateStatus.isPending}
              onClick={() => {
                if (confirmStatus) {
                  updateStatus.mutate(confirmStatus, {
                    onSuccess: () => setConfirmStatus(null),
                  });
                }
              }}
            >
              {updateStatus.isPending ? 'Updating…' : 'Confirm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Fold({
  title,
  sub,
  children,
}: {
  title: string;
  sub: string;
  children: React.ReactNode;
}) {
  return (
    <details className="group rounded-xl border border-border bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block font-medium text-foreground">{title}</span>
          <span className="block truncate text-sm text-muted-foreground">{sub}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-border-subtle px-5 py-4">{children}</div>
    </details>
  );
}

/* ============================================================
   Referrer rendering — captured from the public product page at
   order time. Surfaces UTMs + raw HTTP referrer if either is present.
   ============================================================ */
function hasAttribution(r: OrderReferrer | null | undefined): boolean {
  if (!r) return false;
  return Boolean(
    r.source || r.medium || r.campaign || r.content || r.term || r.referrer,
  );
}

function ReferrerSummary({ r }: { r: OrderReferrer }) {
  const chips: { label: string; value: string }[] = [];
  if (r.source) chips.push({ label: 'source', value: r.source });
  if (r.medium) chips.push({ label: 'medium', value: r.medium });
  if (r.campaign) chips.push({ label: 'campaign', value: r.campaign });
  if (r.content) chips.push({ label: 'content', value: r.content });
  if (r.term) chips.push({ label: 'term', value: r.term });

  return (
    <div className="space-y-2">
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <span
              key={c.label}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary/40 px-1.5 py-0.5 text-[11px]"
            >
              <span className="font-mono uppercase tracking-wider text-muted-foreground">
                {c.label}
              </span>
              <span className="font-medium text-foreground">{c.value}</span>
            </span>
          ))}
        </div>
      )}
      {r.referrer && (
        <p className="break-all text-xs text-muted-foreground">
          From{' '}
          <span className="font-mono text-foreground/80">{r.referrer}</span>
        </p>
      )}
      {r.landingPath && (
        <p className="break-all text-[11px] text-muted-foreground/80">
          Landed on{' '}
          <span className="font-mono">{r.landingPath}</span>
        </p>
      )}
    </div>
  );
}
