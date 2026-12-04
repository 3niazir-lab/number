import type { Metadata } from 'next';
import { Vazirmatn, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';

const vazirmatn = Vazirmatn({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-vazirmatn',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'مدیریت شماره‌های تلگرام مبتنی بر رضایت | استقرار کلودفلر D1',
  description:
    'سامانه فارسی مدیریت و راستی‌آزمایی شماره‌های تلگرام مبتنی بر رضایت کاربر با دیتابیس کلودفلر D1، مولد بازه شماره، ورودی و خروجی اکسل و گزارش سریع CSV.',
  openGraph: {
    title: 'مدیریت شماره‌های تلگرام مبتنی بر رضایت',
    description:
      'سامانه فارسی مدیریت شماره‌های تلگرام مبتنی بر رضایت با دیتابیس کلودفلر D1 و خروجی اکسل و CSV.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'مدیریت شماره‌های تلگرام مبتنی بر رضایت',
    description:
      'سامانه فارسی مدیریت شماره‌های تلگرام مبتنی بر رضایت با دیتابیس کلودفلر D1.',
  },
};

const themeInitScript = `(function(){try{var t=localStorage.getItem('optin_theme');var d=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="fa"
      dir="rtl"
      suppressHydrationWarning
      className={`${vazirmatn.variable} ${ibmPlexMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans antialiased selection:bg-blue-100 dark:selection:bg-blue-900/60 selection:text-blue-900 dark:selection:text-blue-100 transition-colors"
      >
        {children}
      </body>
    </html>
  );
}
