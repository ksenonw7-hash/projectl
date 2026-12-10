# LNU Hub

Розміщення в інтернеті: [Render + Neon](DEPLOY.md). Збірка APK для хмарного API: `npm.cmd run apk:cloud` після налаштування `frontend/.env`.

Мобільний React Native-фронтенд: `frontend/`. [Запуск Android-застосунку](frontend/README.md).

Node.js + TypeScript, PostgreSQL 18. Вхід і реєстрація працюють через бекенд.

## Перший запуск у Windows PowerShell

```powershell
cd C:\Users\VICTUS\source\repos\projectl\backend
npm.cmd install
npm.cmd run db:setup
npm.cmd run db:migrate
npm.cmd run typecheck
npm.cmd run dev
```

Відкрий http://127.0.0.1:3000. Потрібен Node.js 22.13+ (поточний Node.js 26 підходить).

`db:setup` використовує PostgreSQL з `C:/Program Files/PostgreSQL/18/bin`, створює окремий локальний кластер у `backend/data/postgres`, базу `lnu_hub` і користувача `lnu_app` без прав адміністратора. Сервер слухає тільки `127.0.0.1:5433`. Пароль генерується автоматично, адреса підключення записується в `backend/.env`. Для іншої папки встановлення задай `$env:PG_BIN` перед запуском.

`db:migrate` створює таблиці `users` і `sessions`, індекси та переносить користувачів з `backend/data/users.sqlite` зі збереженням паролів. Повторний запуск пропускає наявні записи. Файл SQLite зберігається. Збіги за ID або поштою не перезаписуються.

Паролі користувачів зберігаються як scrypt-хеші із сіллю. Сесії живуть одну добу й зберігаються в PostgreSQL, тому перезапуск бекенду не скидає вхід. База містить SHA-256 хеші токенів сесій.

## Наступні запуски

```powershell
npm.cmd run db:start
npm.cmd run dev
```

Зупинити бекенд: Ctrl+C. Зупинити базу: `npm.cmd run db:stop`. Перевірити її процес: `npm.cmd run db:status`.

`backend/data` і `.env` виключені з Git. Для резервної копії використовуй PostgreSQL `pg_dump`; не видаляй `backend/data`, оскільки там база та локальні облікові дані.

## pgAdmin

Додай сервер: Host `127.0.0.1`, Port `5433`, Maintenance database `lnu_hub`, Username `lnu_app`. Пароль — частина `DATABASE_URL` між `lnu_app:` та `@` у `backend/.env`. Не публікуй цей файл.

Для вже наявного сервера PostgreSQL створи окрему базу і користувача, запиши їхню адресу в `.env` за зразком `.env.example`, тоді виконай `db:migrate`. `db:setup`, `db:start`, `db:stop` призначені для локального кластера цього проєкту.

## Перевірки

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd start
```

Інтеграційний тест потребує запущеної бази. Він створює окрему тимчасову схему, перевіряє реєстрацію, повторну пошту, неправильний пароль, вхід, збереження сесії після перезапуску та вихід, після чого видаляє свою схему.

`GET /api/health` перевіряє з'єднання з PostgreSQL. Доступні також `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`.

Якщо npm повідомляє `ENOTFOUND registry.npmjs.org`, залежності не встановлені: повтори `npm.cmd install` у своєму PowerShell із доступом до інтернету. Після зміни залежностей потрібен саме `npm install`, щоб оновити lock-файл.
