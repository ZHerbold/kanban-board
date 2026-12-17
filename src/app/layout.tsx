import type {Metadata} from 'next';
import {Atkinson_Hyperlegible, Permanent_Marker} from 'next/font/google';
import './globals.css';
import {SiteSwitch} from '@/components/SiteSwitch';

const body = Atkinson_Hyperlegible({variable: '--font-body', subsets: ['latin'], weight: ['400', '700']});
const display = Permanent_Marker({variable: '--font-display', subsets: ['latin'], weight: '400'});

export const metadata: Metadata = {
  title: 'Corkboard · team Kanban board',
  description: 'Plan work as cards and move them across your team board.',
};

export default function RootLayout({children}: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable}`}>
      <body>{children}<SiteSwitch /></body>
    </html>
  );
}
