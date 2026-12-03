# استقرار روی Cloudflare Workers + D1 + Queues + R2

این پروژه به‌صورت بومی برای استقرار کامل روی زیرساخت **Cloudflare** طراحی شده است و از دیتابیس اختصاصی **Cloudflare D1**، صف‌های **Cloudflare Queues** و فضای ذخیره‌سازی موقت **Cloudflare R2** استفاده می‌کند.

## پیش‌نیازها
- حساب کاربری Cloudflare و نصب ابزار `wrangler` (`npm i -g wrangler`)
- توکن ربات تلگرام از `@BotFather`

## مراحل راه‌اندازی گام‌به‌گام در کلودفلر

### ۱. ورود به حساب کلودفلر
```bash
wrangler login
```

### ۲. ساخت دیتابیس D1 و اجرای Migration
```bash
cd cloudflare
wrangler d1 create telegram_optin_db
```
مقدار `database_id` دریافتی را در فایل `cloudflare/wrangler.jsonc` جایگزین کنید، سپس جداول و ایندکس‌ها را ایجاد کنید:
```bash
wrangler d1 migrations apply telegram_optin_db --remote
```

### ۳. ساخت صف (Cloudflare Queues) و باکت R2
```bash
wrangler queues create telegram-optin-jobs
wrangler r2 bucket create telegram-optin-exports
```

### ۴. ثبت متغیرهای محرمانه (Worker Secrets)
هرگز توکن ربات را در کد یا گیت‌هاب قرار ندهید؛ فقط از Secrets استفاده کنید:
```bash
wrangler secret put ADMIN_PASSCODE
wrangler secret put TELEGRAM_BOT_TOKEN
wrangler secret put TELEGRAM_WEBHOOK_SECRET
wrangler secret put TELEGRAM_ADMIN_CHAT_ID
wrangler secret put WEBHOOK_SECRET_PATH
```

### ۵. استقرار Worker و تنظیم Webhook تلگرام
```bash
wrangler deploy
```
سپس آدرس وب‌هوک ربات را در تلگرام ثبت کنید:
```bash
curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://<YOUR_WORKER>.workers.dev/webhook/telegram/<WEBHOOK_SECRET_PATH>",
    "secret_token": "<TELEGRAM_WEBHOOK_SECRET>"
  }'
```
