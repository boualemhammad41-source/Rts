# تشغيل Banners of Iron على GitHub Pages

هذه نسخة ويب من اللعبة الأصلية (React + Vite)، ولا تحتاج إلى Godot.

## النشر
1. أنشئ مستودع GitHub جديداً وارفع محتويات هذا المجلد إليه (لا ترفع المجلد الأب).
2. اجعل اسم الفرع الرئيسي `main`، أو عدّل اسم الفرع في `.github/workflows/deploy.yml` إذا استخدمت اسماً آخر.
3. من المستودع افتح Settings ثم Pages.
4. في Build and deployment اختر GitHub Actions كمصدر النشر.
5. افتح Actions وشغّل `Deploy web game to GitHub Pages` أو ادفع commit جديداً إلى `main`.
6. بعد نجاح النشر سيظهر رابط اللعبة في Settings ثم Pages، وكذلك في نتيجة عملية النشر.

## التشغيل محلياً (اختياري)
تحتاج Node.js، ثم نفّذ `npm ci` وبعدها `npm run dev`.

ملاحظة: تم ضبط Vite على مسارات نسبية لتعمل الملفات عند النشر داخل رابط مشروع GitHub Pages.
