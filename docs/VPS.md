# Развёртывание на VPS с доменом

Инструкция для Ubuntu/Debian с systemd. Схема: **домен → HTTPS Nginx → Node.js API и сайт на 127.0.0.1:8000**. Бот работает отдельной службой на той же машине и использует общую SQLite-базу.

## 1. Домен и программы

- Направьте A-запись домена на публичный IPv4 VPS. Если есть AAAA-запись, она тоже должна указывать на работающий IPv6 этого VPS; иначе удалите её. Дождитесь обновления DNS.
- Разрешите входящие TCP-подключения на 80 и 443 порты в настройках провайдера и файрвола VPS. SSH должен оставаться доступен.
- Установите Node.js 24 так, чтобы команда `/usr/bin/node --version` показывала версию 24. При другом пути измените `ExecStart` в обоих файлах служб. Установите `nginx`, `certbot` и плагин `python3-certbot-nginx` из поддерживаемых репозиториев вашей системы. Выполните установку с правами администратора.

## 2. Загрузка проекта

Создайте отдельного системного пользователя и каталог. Команды ниже предназначены для сервера, а не для локального компьютера:

```bash
sudo useradd --system --user-group --home-dir /opt/misis-sport --shell /usr/sbin/nologin misis-sport
sudo mkdir -p /opt/misis-sport
sudo chown misis-sport:misis-sport /opt/misis-sport
```

Скопируйте **содержимое** папки `misis-sport` в `/opt/misis-sport`, например из своего Git-репозитория или через SFTP. Нужны в том числе скрытый `.env.example`, папки `public`, `src`, `config`, `data` и `deploy`. Существующие базы из `data/` при обновлении не перезаписывайте и не удаляйте. Затем:

```bash
sudo chown -R misis-sport:misis-sport /opt/misis-sport
sudo chmod 700 /opt/misis-sport/data
sudo cp -n /opt/misis-sport/.env.example /opt/misis-sport/.env
sudo chown misis-sport:misis-sport /opt/misis-sport/.env
sudo chmod 600 /opt/misis-sport/.env
sudo nano /opt/misis-sport/.env
```

Укажите `HOST=127.0.0.1`, `PORT=8000`, токен бота в `TELEGRAM_BOT_TOKEN`, список ID преподавателей в `TEACHER_TELEGRAM_IDS` и `MINI_APP_URL=https://sport.example.com/`, заменив домен своим. Токен не включайте в исходники. В обоих процессах будет использоваться один `.env`. Для запуска только сайта токен можно не задавать, но Telegram-функции тогда не заработают.

## 3. Службы сайта и бота

```bash
sudo cp /opt/misis-sport/deploy/systemd/misis-sport-web.service /etc/systemd/system/
sudo cp /opt/misis-sport/deploy/systemd/misis-sport-bot.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now misis-sport-web
sudo systemctl status misis-sport-web
```

После настройки токена запустите бота:

```bash
sudo systemctl enable --now misis-sport-bot
sudo systemctl status misis-sport-bot
```

При изменении `.env` перезапускайте обе службы: `sudo systemctl restart misis-sport-web misis-sport-bot`. Журналы: `sudo journalctl -u misis-sport-web -n 100 --no-pager` и `sudo journalctl -u misis-sport-bot -n 100 --no-pager`. Запускайте только один экземпляр бота для одного токена. Если ранее для него был установлен webhook, настройте переход на long polling по документации Telegram.

## 4. Nginx и HTTPS

```bash
sudo cp /opt/misis-sport/deploy/nginx/misis-sport.conf /etc/nginx/sites-available/misis-sport
sudo nano /etc/nginx/sites-available/misis-sport
```

В файле замените `sport.example.com` на свой домен. Если порт Node изменён, измените его и в `proxy_pass`. Включите конфигурацию и проверьте её:

```bash
sudo ln -s /etc/nginx/sites-available/misis-sport /etc/nginx/sites-enabled/misis-sport
sudo nginx -t
sudo systemctl reload nginx
```

Откройте `http://ваш-домен/` и убедитесь, что приложение отвечает. Если используется стандартный сайт Nginx, проверьте, что его настройки не конфликтуют с новым доменом. Затем получите сертификат и настройте HTTPS:

```bash
sudo certbot --nginx -d sport.example.com
sudo certbot renew --dry-run
```

Замените домен в команде своим. Проверьте автоматическое продление сертификата в конфигурации установленного Certbot. HTTP-сервер Node должен оставаться на `127.0.0.1`; не открывайте порт 8000 наружу.

## 5. Telegram Mini App и проверка

В @BotFather настройте Mini App на тот же `https://` адрес, что указан в `MINI_APP_URL`. Студент открывает бота в личном чате, нажимает `/start` и кнопку приложения. Преподаватель с ID из `.env` видит панель создания занятий. Для напоминаний бот должен оставаться запущенным.

Проверьте HTTPS, выбор слотов с разных устройств, запись, права преподавателя, посещаемость, фактическое получение напоминания и восстановление данных после перезапуска служб. Данные в `data/*.sqlite3` хранятся на VPS; делайте резервные копии в закрытом месте. Для согласованного копирования остановите обе службы, скопируйте обе SQLite-базы и затем снова запустите службы. Не публикуйте базы и `.env`.

Пример конфигурации подготовлен без доступа к вашему VPS и не был развёрнут или проверен на конкретном сервере. Реальная эксплуатация потребует отдельной настройки защиты, резервного копирования и управления доступом.
