# استقرار کامل روی کلودفلر (فقط Cloudflare Workers + دیتابیس D1)

این پوشه شامل پیکربندی کامل سمت سرور و اسکریپت ساخت فرانت‌اند استاتیک برای اجرای کامل سامانه **مدیریت شماره‌های تلگرام مبتنی بر رضایت** روی شبکه لبه کلودفلر است؛ **بدون نیاز به R2 یا Queues** و تنها با استفاده از **Cloudflare D1**.

## ۱. دیتابیس اختصاصی D1 (اتصال خودکار یا دستی)

در Wrangler نسخه ۴ به بالا با حذف `database_id` جعلی، دیتابیس `optin-numbers-db` به صورت خودکار ساخته و متصل می‌شود و جداول نیز در اولین اجرا توسط Worker ساخته می‌شوند. در صورت تمایل به استفاده از یک دیتابیس از پیش ساخته‌شده:

```bash
npx wrangler d1 create optin-numbers-db
```

در این حالت خط `database_id = "<YOUR_D1_DATABASE_ID>"` را در `wrangler.toml` ریشه فعال کنید و در صورت نیاز مایگریشن‌ها را دستی اجرا نمایید:

```bash
npx wrangler d1 migrations apply optin-numbers-db --remote
```

## ۲. وارد کردن متغیرها و کلیدهای محرمانه در کلودفلر

چهار متغیر زیر به طور کامل در Worker پشتیبانی می‌شوند:
- `ADMIN_PASSCODE`
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_WEBHOOK_SECRET`
- `TELEGRAM_ADMIN_CHAT_ID`

### روش اول: از طریق پنل وب کلودفلر (Cloudflare Dashboard)
در داشبورد کلودفلر به مسیر زیر بروید و متغیرها را در بخش **Variables and Secrets** اضافه کنید:
`Workers & Pages -> number -> Settings -> Variables and Secrets -> + Add`

### روش دوم: از طریق خط فرمان Wrangler
```bash
npx wrangler secret put ADMIN_PASSCODE
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put TELEGRAM_ADMIN_CHAT_ID
```

یا با ساخت فایل `.dev.vars` (بر اساس `cloudflare/.dev.vars.example`) و اجرای یکباره:
```bash
npx wrangler secret bulk .dev.vars
```

## ۳. استقرار کامل (فرانت‌اند + API + دیتابیس D1)

از ریشه پروژه دستور استقرار زیر را اجرا کنید (یا مخزن گیت‌هاب را به بخش **Cloudflare Workers** متصل کنید تا از `wrangler.toml` ریشه استفاده شود؛ دقت کنید به جای بیلد پیش‌فرض `bun run build` در Pages، دستور بیلد `npm run cf:build` و دستور استقرار `npx wrangler deploy` باشد):

```bash
npx wrangler deploy
```

(یا: `npm run cf:deploy`)

## ۴. ثبت وب‌هوک ربات تلگرام

پس از دپلوی، آدرس وب‌هوک ربات تلگرام را روی دامنه Worker خود تنظیم کنید:

```bash
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://<YOUR_WORKER_DOMAIN>/api/webhook/telegram/<TELEGRAM_WEBHOOK_SECRET>","secret_token":"<TELEGRAM_WEBHOOK_SECRET>"}'
```
