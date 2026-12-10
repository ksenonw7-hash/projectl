# LNU Hub: Render + Neon

Node.js бекенд працює на Render, PostgreSQL — на Neon. Firebase не потрібен.

## 1. Створення бази Neon

1. Увійди на https://console.neon.tech та створи проєкт на тарифі Free.
2. Обери PostgreSQL і регіон Frankfurt, якщо він доступний.
3. У Connect увімкни connection pooling і скопіюй PostgreSQL connection string.
4. Для перевірки сертифіката використовуй параметр `sslmode=verify-full` замість `sslmode=require`. Збережи решту параметрів рядка.

Цей рядок містить пароль. Його потрібно вводити лише в Environment на Render; у Git і мобільний застосунок його не додаємо.

## 2. Розміщення бекенду Render

1. Завантаж зміни проєкту до свого GitHub репозиторію, включно з `render.yaml`, `backend/src`, `backend/sql`, `backend/scripts`, `backend/public`, `backend/package.json`, `backend/package-lock.json` і `backend/tsconfig.json`. Локальні `.env` і `backend/data` залишаються на комп’ютері.
2. Увійди на https://dashboard.render.com та обери **New → Blueprint**.
3. Підключи репозиторій `f1lef/projectl` і гілку зі змінами.
4. Render прочитає `render.yaml`: Node.js, Free, Frankfurt, коренева папка `backend`.
5. У `DATABASE_URL` встав рядок підключення Neon і створи сервіс. План має бути **Free**. Базу Render Postgres створювати не потрібно.
6. Дочекайся стану Live. Відкрий `https://АДРЕСА-СЕРВІСУ.onrender.com/api/health`: очікувана відповідь `{"status":"ok","database":"postgresql"}`.

Таблиці `users` і `sessions` створюються автоматично під час запуску. Нова база Neon спочатку порожня: локальні облікові записи автоматично не переносяться. Для їх перенесення потрібен окремий експорт/імпорт PostgreSQL. Локальна база залишається на місці.

За ручного створення Web Service: Root Directory `backend`, Build Command `npm ci --include=dev && npm run build`, Start Command `npm start`, Health Check `/api/health`. Змінні: `NODE_VERSION=22.22.0`, `NODE_ENV=production`, `HOST=0.0.0.0`, `DATABASE_URL` із Neon. `PORT` задає Render.

## 3. Підключення Android

Створи або зміни `frontend/.env`, вказавши реальну адресу сервісу:

```dotenv
EXPO_PUBLIC_API_URL=https://АДРЕСА-СЕРВІСУ.onrender.com
```

У PowerShell з кореня проєкту виконай:

```powershell
npm.cmd run apk:cloud
```

APK буде в `frontend/artifacts/LNU-Hub-cloud.apk`. Встанови його на телефон: для входу та реєстрації потрібен інтернет, USB і ввімкнений ноутбук не потрібні. Після зміни адреси API APK слід перебудувати. Це тестова збірка з тестовим підписом.

Для локального тестування попередні команди `npm.cmd run apk:test` та `npm.cmd run phone:connect` збережені.

## Обмеження Free

Render засинає після 15 хвилин без запитів; пробудження займає приблизно хвилину. Застосунок очікує відповідь до двох хвилин. Файли на диску безплатного сервісу не зберігаються після перезапуску; майбутні завантаження фотографій потребують окремого сховища. Дані користувачів і сесії зберігаються в Neon.

Безплатний Neon має квоти на розмір бази, обчислення та трафік. При вичерпанні місячних квот доступ може призупинитися до їх поновлення. Безплатні сервіси підходять для тестування; безперервна доступність не гарантується.

Документація: https://render.com/docs/free, https://render.com/docs/blueprint-spec, https://neon.com/pricing.
