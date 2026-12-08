import './globals.css';
export const metadata = { title: 'TripSplit', description: 'Plan together, split fairly.' };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
