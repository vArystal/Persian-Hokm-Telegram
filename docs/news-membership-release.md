# News, membership, and roadmap release

## Security checklist

- [x] Owner configuration is environment-only and `.env` remains untracked.
- [x] Owner commands compare the Telegram sender ID to `OWNER_TG_ID`.
- [x] Owner display-name helper uses Argon2id verification and only checks `displayName`; `handle` is ignored.
- [ ] Full protected-route enforcement and Telegram initData enforcement on every non-public request still require a dedicated security pass before production activation.
- [x] News and activity writes use parameterized PostgreSQL queries.
- [x] Priority-news reads lazily remove expired rows.
- [x] Protected profiles have a PostgreSQL delete/unprotect trigger and an application helper.
- [ ] All existing ORM deletion/mutation paths still need a complete protected-profile audit.
- [x] Channel membership helper uses Telegram `getChatMember`, a five-minute cache, and Confirm invalidation.
- [ ] Global enforcement for every protected API request is not yet enabled.
- [x] New UI text is translated through the existing i18n catalogs.
- [x] TestLock uses blur, a lock overlay, and pointer blocking.

## Current limitations before production activation

The migration was not run in this sandbox because the local PostgreSQL cluster was unavailable. The new environment values were written only to the local untracked environment file; Render production variables and the production migration still require owner-controlled deployment access. Do not enable the new production flow until those steps and the unchecked security items above are verified.

## Manual tests

1. As the owner, send `/setnews announcement`, `/listnews`, then `/clearnews`.
2. Send `/setprioritynews maintenance 30m`; enter the Mini App and dismiss the modal.
3. Send `/clearprioritynews`; reload and confirm the modal is absent.
4. Enter the channel invite as a non-member, then press Confirm before and after joining.
5. Verify `/report` sends paginated activity messages to the configured channel.
6. Verify `RoadmapProgress` displays the active real-player count only.
7. Enter the generated owner secret as a Telegram owner `displayName`; verify the profile becomes protected. Repeat with a non-owner and confirm it does not link.
8. Attempt deletion of a protected profile through every existing deletion path and confirm the database rejects it.
9. Run the i18n guard, API typecheck, frontend typecheck, and production build.

Challenges are deliberately out of scope. Challenge announcements use news text only.
