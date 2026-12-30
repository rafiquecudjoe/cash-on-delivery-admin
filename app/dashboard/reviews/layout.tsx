import { connection } from 'next/server';

// Rendered per request: on a prebuilt page, Next 16.2 ignores ?page= changes after a refresh.
export default async function ReviewsLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return children;
}
