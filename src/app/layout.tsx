import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import EditorialChatPanel from '@/components/editorial-chat-panel';
import { Sidebar } from '@/components/Sidebar';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'AI WordPress Manager',
  description: 'Manage your Hostinger WordPress blog with AI',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${inter.className} bg-neutral-950 text-white min-h-screen`}>
        <div className="flex min-h-screen">
          <Sidebar />
          <main className="flex-1 min-w-0">
            <div className="max-w-7xl mx-auto p-8">
              {children}
            </div>
          </main>
          <EditorialChatPanel />
        </div>
      </body>
    </html>
  );
}
