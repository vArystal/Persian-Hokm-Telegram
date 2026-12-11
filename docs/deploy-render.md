# Render deployment checklist

Set these variables in the Render service environment. Never commit real values here.

| Variable | Required | Value |
|---|---:|---|
| `NODE_ENV` | yes | `production` |
| `PORT` | yes | Render-provided port or the service default |
| `DATABASE_URL` | yes | `<POSTGRES_CONNECTION_STRING>` |
| `SESSION_SECRET` | yes | `<RANDOM_SECRET_AT_LEAST_16_CHARS>` |
| `TELEGRAM_BOT_TOKEN` | yes | `<TELEGRAM_BOT_TOKEN>` |
| `TELEGRAM_BOT_MODE` | yes | `polling` |
| `TELEGRAM_WEB_APP_URL` | yes | `https://<production-domain>` |
| `ALLOWED_ORIGINS` | yes | `https://<production-domain>` |
| `OWNER_TG_ID` | yes | `<OWNER_TELEGRAM_NUMERIC_ID>` |
| `CHANNEL_ID` | yes | `<TELEGRAM_CHANNEL_ID>` |
| `CHANNEL_INVITE_LINK` | yes | `https://t.me/<invite>` |
| `SECRET_CODE_HASH` | yes | `<ARGON2ID_HASH>` |
| `ADMIN_IDS` | yes | `<COMMA_SEPARATED_ADMIN_IDS>` |
| `ADMIN_LOG_CHANNEL_ID` | recommended | `<ADMIN_LOG_CHANNEL_ID>` |
| `ADMIN_LOG_ENABLED` | yes | `true` |
| `RATE_LIMIT_PROFILE` | yes | `production` |

The bot must be an administrator in `CHANNEL_ID` with permission to call `getChatMember` and post reports. The configured origin must exactly match the Mini App origin.

At startup, production refuses to serve if any required variable is missing or malformed. The error lists only variable names, never secret values.

After updating Render:

1. Deploy the pushed commit.
2. Confirm the deployment logs show the migration completed before the API starts.
3. Confirm `GET /api/healthz` returns `200`.
4. Test Telegram initData with a subscribed member.
5. Test a non-member receives `CHANNEL_MEMBERSHIP_REQUIRED` and the invite link.
6. Test `/report` from the owner account and confirm paginated messages appear in the channel.
7. Confirm the old `SECRET_CODE_HASH` is absent from Render and the new secret file is deleted from the local machine after transfer.
