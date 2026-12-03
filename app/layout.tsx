import type { Metadata } from 'next';
import { Vazirmatn, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const vazirmatn = Vazirmatn({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-vazirmatn',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'مدیریت شماره‌های تایید شده تلگرام | Cloudflare D1',
  description:
    'سامانه مدیریت و راستی‌آزمایی رضایت‌محور شماره‌های تلگرام مبتنی بر Cloudflare Workers و D1 با پشتیبانی از ورودی اکسل و خروجی XLSX، CSV و TXT',
  openGraph: {
    title: 'مدیریت شماره‌های تایید شده تلگرام | Cloudflare D1',
    description:
      'سامانه مدیریت و راستی‌آزمایی رضایت‌محور شماره‌های تلگرام مبتنی بر Cloudflare Workers و D1',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'مدیریت شماره‌های تایید شده تلگرام | Cloudflare D1',
    description:
      'سامانه مدیریت و راستی‌آزمایی رضایت‌محور شماره‌های تلگرام مبتنی بر Cloudflare Workers و D1',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="fa"
      dir="rtl"
      className={`${vazirmatn.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans antialiased transition-colors duration-150"
      >
        {children}
      </body>
    </html>
  );
}
