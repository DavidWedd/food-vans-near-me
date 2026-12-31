import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Markets & Events - Food Vans Near Me',
  description:
    'Markets all around Tasmania, with days, times and a map, from Salamanca and Farm Gate in Hobart to Launceston, the East Coast, the Huon and the North West.',
  alternates: { canonical: '/markets' },
};

export default function MarketsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
