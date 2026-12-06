# Kan Go Box - Frontend

1. شغّل الباك (`npm run start:dev`) وتأكد من عمل `npx prisma db seed`.
2. من داخل هذا المجلد: `node serve.js`
3. افتح http://localhost:5173

- عنوان الـ API بملف `config.js`.
- إذا `ALLOWED_ORIGINS` معرّف عندك بملف `.env` لازم يتضمن `http://localhost:5173`.
- حسابات الـ seed: admin@kangobox.com / Admin123!، mover@kangobox.com / Mover123!، customer@kangobox.com / Customer123!
- رمز QR يحتاج إعداد Cloudinary، وإيميل الاستعادة يحتاج SMTP.
- التوكنات محفوظة بـ localStorage: مناسب للتجربة، والأفضل للإنتاج refresh token بـ httpOnly cookie.
