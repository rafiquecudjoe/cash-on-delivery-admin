'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { productSummary } from '@/lib/orders-api';
import { listReviews, type Review } from '@/lib/reviews-api';
import { parseApiError } from '@/lib/format';
import { cn } from '@/lib/utils';

function parsePage(raw: string | null): number {
  const n = Number(raw ?? '1');
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function ReviewsListPage() {
  const router = useRouter();
  const params = useSearchParams();
  const page = parsePage(params.get('page'));

  const { data, isLoading, error } = useQuery({
    queryKey: ['reviews', page],
    queryFn: () => listReviews({ page, pageSize: 20 }),
  });

  function goToPage(n: number) {
    router.replace(`/dashboard/reviews?page=${n}`);
  }

  return (
    <div className="space-y-10">
      {/* ============== HEADER ============== */}
      <header className="reveal flex flex-col gap-2">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
          Customers
        </p>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="font-display text-4xl font-semibold tracking-tight md:text-[44px]">
            Reviews
          </h1>
          {data && (
            <p className="num-display text-2xl text-muted-foreground">
              {data.total.toLocaleString()}
              <span className="ml-1.5 font-sans text-xs uppercase tracking-[0.18em] text-muted-foreground/70">
                total
              </span>
            </p>
          )}
        </div>
      </header>

      {/* ============== ERROR / EMPTY ============== */}
      {error && (
        <p className="text-sm text-destructive">
          Could not load reviews: {parseApiError(error)}
        </p>
      )}
      {data && data.total === 0 && <EmptyReviews />}
      {data && data.total > 0 && data.data.length === 0 && (
        <p className="text-sm text-muted-foreground">
          There are no reviews on this page.{' '}
          <Link href="/dashboard/reviews?page=1" className="text-foreground underline underline-offset-4">
            Back to page 1
          </Link>
        </p>
      )}

      {/* ============== TABLE ============== */}
      {isLoading && <ListSkeleton />}
      {data && data.data.length > 0 && (
        <section className="reveal" style={{ animationDelay: '140ms' }}>
          {/* MOBILE — stacked cards under md */}
          <ul className="space-y-3 md:hidden">
            {data.data.map((r, i) => (
              <li
                key={r.id}
                className="reveal rounded-xl border border-border bg-card p-4"
                style={{ animationDelay: `${160 + i * 20}ms` }}
              >
                <div className="flex items-center justify-between gap-3">
                  <Rating value={r.rating} />
                  <span className="text-xs text-muted-foreground">{formatDate(r.createdAt)}</span>
                </div>
                <Comment text={r.comment} className="mt-3" />
                <div className="mt-3 min-w-0 wrap-anywhere">
                  <CustomerLink order={r.order} />
                  <p className="text-sm text-foreground">{productSummary(r.order)}</p>
                  <p className="mt-0.5 font-mono text-xs uppercase tracking-wide text-muted-foreground">
                    #{r.order.code}
                  </p>
                </div>
              </li>
            ))}
          </ul>

          {/* DESKTOP — full table at md+ */}
          <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
            <table className="w-full text-sm">
              <thead className="border-b border-border-subtle bg-secondary/30">
                <tr className="text-left">
                  <th className="px-5 py-3 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                    Rating
                  </th>
                  <th className="w-full px-3 py-3 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                    Comment
                  </th>
                  <th className="px-3 py-3 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                    Customer
                  </th>
                  <th className="hidden px-5 py-3 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground lg:table-cell">
                    Date
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {data.data.map((r, i) => (
                  <tr
                    key={r.id}
                    className="reveal align-top"
                    style={{ animationDelay: `${160 + i * 20}ms` }}
                  >
                    <td className="px-5 py-3.5">
                      <Rating value={r.rating} />
                      {/* date column doesn't fit beside the comment until lg */}
                      <p className="mt-1 text-xs text-muted-foreground lg:hidden">
                        {formatDate(r.createdAt)}
                      </p>
                    </td>
                    <td className="px-3 py-3.5">
                      <Comment text={r.comment} />
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex w-28 flex-col leading-tight wrap-anywhere lg:w-52">
                        <CustomerLink order={r.order} />
                        <span className="text-xs text-foreground">{productSummary(r.order)}</span>
                        <span className="font-mono text-[10.5px] uppercase tracking-wide text-muted-foreground">
                          #{r.order.code}
                        </span>
                      </div>
                    </td>
                    <td className="hidden whitespace-nowrap px-5 py-3.5 text-muted-foreground lg:table-cell">
                      {formatDate(r.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* ============== PAGINATION ============== */}
          <div className="mt-5 flex items-center justify-between text-sm">
            <p className="text-muted-foreground">
              <span className="num-display text-foreground">{data.total}</span> review{data.total === 1 ? '' : 's'}
              <span className="mx-2 text-border">·</span>
              page {data.page} of {data.totalPages}
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => goToPage(page - 1)}
              >
                <ChevronLeft className="size-4" /> Prev
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= data.totalPages}
                onClick={() => goToPage(page + 1)}
              >
                Next <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function Rating({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`${value} out of 5 stars`} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden
          className={cn('size-4', n <= value ? 'fill-accent text-accent' : 'text-muted-foreground')}
        />
      ))}
    </span>
  );
}

function Comment({ text, className }: { text: string | null; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    // Also fires when a hidden card or table copy becomes visible at a breakpoint.
    const observer = new ResizeObserver(() => setCut(el.scrollHeight - el.clientHeight > 1));
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, open]);

  if (!text) return <p className={cn('text-muted-foreground', className)}>No comment</p>;
  return (
    <div className={className}>
      {/* wrap-anywhere, not wrap-break-word: only it lets a table cell shrink below a long word */}
      <p
        ref={ref}
        className={cn('whitespace-pre-line wrap-anywhere text-foreground', !open && 'line-clamp-4')}
      >
        {text}
      </p>
      {(cut || open) && (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="mt-1 px-0 underline"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Show less' : 'Show more'}
        </Button>
      )}
    </div>
  );
}

function CustomerLink({ order }: { order: Review['order'] }) {
  return (
    <Link
      href={`/dashboard/orders/${order.id}`}
      className="text-sm font-medium text-foreground underline-offset-4 hover:underline"
    >
      {order.customerName}
    </Link>
  );
}

function EmptyReviews() {
  return (
    <div className="reveal flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-secondary/20 px-6 py-20 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
        <Star className="size-5" />
      </div>
      <h3 className="font-display text-lg font-semibold tracking-tight">No reviews yet</h3>
      <p className="max-w-sm text-sm text-muted-foreground">
        When customers leave a review from their order page, it appears here.
      </p>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="border-b border-border-subtle bg-secondary/30 px-5 py-3">
        <Skeleton className="h-3 w-32" />
      </div>
      <div className="divide-y divide-border-subtle">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-5 py-4">
            <Skeleton className="h-4 w-24" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
