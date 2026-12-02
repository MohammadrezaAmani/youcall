# گپ مستقیم — Direct P2P Chat (PoC)


پیام‌رسان وب فارسی دونفره، بدون وابستگی فرانت‌اند، بدون Relay و بدون پایگاه داده پیام‌ها. نسخه آزمایشی فقط متن زنده، رسید دریافت و جزئیات اتصال را ارائه می‌کند.

## استقرار Worker

نیازمندی: Node.js 22+، حساب Cloudflare با Workers و Durable Objects.

```bash
cd worker
npx --yes wrangler@4 login
npx --yes wrangler@4 deploy
```

آدرس HTTPS خروجی `*.workers.dev` را کپی کنید. سلامت Worker:

```bash
curl -fsS https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev/health
```

خروجی `ok` است. در اولین اجرا ممکن است Cloudflare درخواست ساخت workers.dev subdomain کند. نام Worker در `worker/wrangler.toml` قابل تغییر است.

## انتشار فرانت‌اند

1. در GitHub یک repository جدید بسازید.
2. محتویات این پروژه را در ریشه آن قرار دهید. در `docs/chat-config.js` مقدار `WORKER_URL` را با آدرس HTTPS واقعی Worker تنظیم کنید؛ یا آن را خالی بگذارید و در UI وارد کنید.
3. فایل‌ها را push کنید. در Settings → Pages → Build and deployment → Source گزینه GitHub Actions را انتخاب کنید. اگر اولین workflow قبل از تنظیم Pages شکست خورد، آن را دوباره اجرا کنید.

```bash
# from project root, after configuring WORKER_URL if desired
 git init -b main
 git add .
 git commit -m 'Initial direct P2P chat PoC'
 git remote add origin https://github.com/YOUR-USER/YOUR-REPO.git
 git push -u origin main
```

Workflow فایل‌های `docs/` را پس از تست منتشر می‌کند. وابستگی، bundler یا npm install برای کلاینت وجود ندارد. اگر از Pages با مسیر /repo/ استفاده می‌کنید، همه منابع نسبی هستند.

## آزمون دو گوشی

- گوشی A سایت Pages را باز کند و آدرس Worker را وارد کند (اگر پیش‌فرض تعریف نشده). «ساخت گفت‌وگو» و «کپی لینک دعوت» را بزند.
- گوشی B لینک دعوت را باز کند و «ورود به گفت‌وگو» را بزند. بهتر است دو اپراتور یا Wi-Fi و دیتای سیم‌کارت جداگانه باشند. هر دو صفحه باز بمانند.
- پس از اتصال، در جزئیات، مسیر host/srflx/prflx و قطع WebSocket را بررسی کنید. سپس پیام دوطرفه بفرستید؛ تیک دوم نشان‌دهنده رسید دریافت است، نه خوانده شدن.
- در صورت عدم امکان NAT traversal یا عدم تأیید مسیر مستقیم، برنامه پیام نمی‌فرستد. در صورت قطع، هر دو طرف «اتصال مجدد» را بزنند.

## قرارداد امنیتی و محدودیت‌ها

- کلید تصادفی ۲۵۶ بیتی در URL fragment قرار دارد (fragment در درخواست HTTP ارسال نمی‌شود). لینک دعوت یک credential محرمانه است. فقط از کانال امن به مخاطب موردنظر بدهید. دارنده لینک می‌تواند به اتاق وارد شود؛ هویت واقعی افراد مستقلاً تأیید نشده است.
- HKDF-SHA-256 شناسه غیرمستقیم اتاق و کلیدهای مجزای AES-256-GCM برای signaling و data را مشتق می‌کند. پیام‌ها با nonce تصادفی و AAD شامل شناسه session و جهت محافظت می‌شوند. SDP شامل fingerprint اتصال با همین روش رمزنگاری و اصالت‌سنجی می‌شود.
- Worker صرفاً envelope رمزنگاری‌شده signaling را بین دو WebSocket در Durable Object منتقل می‌کند. هیچ کد ذخیره‌سازی محتوای پیام یا ارسال چت روی WebSocket وجود ندارد. Worker نمی‌تواند ماهیت ciphertext ارسالی یک کلاینت دستکاری‌شده را مستقلاً تشخیص دهد. Worker و STUN همچنان metadata شبکه را می‌بینند. کلید در هیچ درخواست HTTP/WSS برنامه ارسال نمی‌شود. بعد از handshake و تأیید مسیر، هر دو WebSocket بسته می‌شوند.
- WebRTC DataChannel دارای DTLS است؛ payload نیز با AES-GCM رمز می‌شود. هیچ TURN تنظیم نشده است. candidate از نوع relay رد می‌شود و UI تا تأیید candidate pair مستقیم باز نمی‌شود. بررسی stats دوره‌ای و قبل از ارسال انجام می‌شود.
- GitHub Pages باید از کد قابل اعتماد ارائه شود؛ اگر میزبان، مرورگر یا دستگاه آلوده باشد، امنیت تضمین نمی‌شود. این PoC ممیزی امنیتی مستقل ندارد و جایگزین پیام‌رسان ممیزی‌شده نیست. کلید دعوت قابل استفاده مجدد است و forward secrecy مستقل در لایه AES پیاده نشده؛ DTLS خود سازوکار امنیت نشست را دارد. افشای لینک دعوت ممکن است محتوای رمز‌شده ضبط‌شده در لایه کاربردی را در معرض خطر قرار دهد.
- تاریخچه فقط در حافظه صفحه است؛ رفرش یا بستن صفحه آن را پاک می‌کند. هیچ analytics یا ذخیره سمت سرور وجود ندارد. ارسال آفلاین، اعلان پس‌زمینه، فایل، گروه، حساب کاربری و reconnect خودکار خارج از این PoC هستند. هیچ تضمینی برای اتصال مستقیم همه NATها وجود ندارد. مسیر P2P همچنان از روترهای اینترنت می‌گذرد.

## تست

```bash
node --test tests/*.test.mjs
node --check docs/chat-client.js
node --check worker/src/index.mjs
```

تست اختیاری مرورگر (نیازمند Chromium، OpenSSL و Python):

```bash
python -m pip install aiohttp playwright
python tests/browser_smoke.py
```

این تست دو صفحه Chromium واقعی و یک WSS هماهنگ‌کننده محلی شبیه‌سازی‌شده را به کار می‌گیرد؛ جایگزین آزمون Cloudflare و دو اپراتور واقعی نیست. در محیط تولید فایل، اجرای تست مرورگر به علت سیاست مسدودکننده Chromium (`ERR_BLOCKED_BY_ADMINISTRATOR`) تکمیل نشد. چهار تست Node موفق بودند. Worker به حساب واقعی deploy نشده است.

## منابع فنی

- https://developers.cloudflare.com/durable-objects/best-practices/websockets/
- https://developer.mozilla.org/en-US/docs/Web/API/RTCTransportStats/selectedCandidatePairId
# youcall
