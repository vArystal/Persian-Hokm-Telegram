# Hokm Arena — Original 200-Item Feature Wishlist (verbatim)

Recovered and committed 2026-09-17. This is the source document the phase-7
audit was scored against and the canonical feature catalog. Status tracking
for every item lives in `README.md` §20.

---

## 🇮🇷 A. Iranian Visual Identity & Theming (1–22)

1. Persian color palette – Turquoise (firoozeh), Lapis blue, Saffron gold, Pomegranate red, Ivory.
2. Eslimi/Arabesque borders on cards, buttons, and panels.
3. Girih (geometric tile) patterns as table felt textures.
4. Persian carpet table themes (Tabriz, Kashan, Nain, Qom designs).
5. Muqarnas/Mirror-work (Ayeneh-kari) style backgrounds for the lobby.
6. Nastaliq calligraphy font for titles; clean Persian UI font (Vazirmatn/Sahel) for body.
7. Tile-work (Kashi-kari) card backs – Sheikh Lotfollah dome, Nasir-al-Mulk stained glass.
8. ⭐ Iranian playing-card face designs – Shah/Vazir/Sarbaz instead of King/Queen/Jack (Ganjifeh-inspired art).
9. Regional table skins – Isfahan (Si-o-se-pol), Shiraz (Hafezieh), Yazd (windcatchers), Caspian forest, Persian Gulf, Tehran night skyline.
10. Seasonal themes – Nowruz (Haft-sin table), Yalda (pomegranate & watermelon), Mehregan, Chaharshanbe Suri (fire particles).
11. Persian miniature-painting style illustrations for tutorials and loading screens.
12. Shamseh (sunburst medallion) as the central table marker where trick cards land.
13. Tea glass (estekan) & samovar as ambient table props.
14. Persian numerals option (۱۲۳) toggle for scores.
15. Full RTL layout support with mirror-flipped UI for Persian; LTR for English.
16. Bilingual UI – Persian, English (plus Azeri/Kurdish/Arabic for expansion).
17. Persian proverbs as loading tips ("هرکه بامش بیش، برفش بیشتر").
18. Traditional Persian music – Setar, Santur, Tar ambient loops (togglable).
19. Iranian voice packs – "حکم دل!", "بریدم!", "کوت!" with different accents (Tehrani, Isfahani, Shirazi, Mashhadi).
20. Hakem's "crown" – a Persian Kiani-crown or turban icon over the current Hakem's avatar.
21. Trump suit indicator displayed as an ornate Persian tile plaque.
22. Persian-style avatars – Rostam, Sohrab, Tahmineh, Gordafarid, Kaveh, Arash, Anahita, traditional costumes from each province.

## 🃏 B. 3D Cards & Game Table (23–48)

23. True 3D cards (Three.js / Babylon.js / Unity WebGL) with thickness, edge shading, and gloss.
24. Physically-based materials – matte paper, foil, holographic, glass, wood, gold-leaf cards.
25. Card fan in hand with natural arc and perspective tilt.
26. Card-hover lift – card rises and glows when touched.
27. Drag-and-drop play with snap-to-center or tap-to-play option.
28. Flick-to-play gesture with velocity-based flight arc.
29. Realistic dealing animation – cards fly from dealer with slight rotation and stack sound.
30. 5-card "Hakem peek" animation – first 5 cards land spotlighted for the Hakem.
31. Trick-collection animation – winning team's cards sweep to their side and stack.
32. Cut/Boresh (trump) effect – sword-slash or lightning flash when a trump beats a suit.
33. Koot celebration – fireworks/Chaharshanbe-Suri style; Hakem-Koot shows dramatic "shame" effect (broken crown falling).
34. Camera angles – Top-down, 30° perspective, and cinematic "trick replay" view.
35. Dynamic lighting – lamp/candle over table with soft shadows.
36. Card sorting – auto-sort by suit (trump first) with manual reorder.
37. Playable-card highlighting – illegal cards dimmed (follow-suit enforcement).
38. Last trick review – tap to see previous trick in 3D mini-window.
39. Trick counter – ornate 7-slot tally per team (filled with tile pieces).
40. Hand-round tracker – 7-round scoreboard shown as a Persian tile mosaic.
41. Turn timer – circular Shamseh-style ring that depletes; pulses in last 5 seconds.
42. Auto-play on timeout (lowest legal card) with warning.
43. Table chat bubbles rendered in 3D space above avatars.
44. Emote wheel – 3D animated tea glass, thumbs-up, facepalm, "زرنگی نکن", clapping.
45. Partner signal restriction – no private chat with partner during hand (anti-cheat).
46. Slow-motion "winning card" replay on hand-deciding trick.
47. Haptic feedback (Telegram WebApp HapticFeedback API) on play, win, and Koot.
48. Performance modes – Ultra 3D / Lite 3D / 2D fallback for old phones.

## 🎮 C. Game Modes & Rules (49–72)

49. Classic 4-player Hokm (2v2).
50. 3-player Hokm (with 2s removed / dummy rules).
51. 2-player Hokm (Iranian 2-player draw variant).
52. Nares (reverse Hokm) – lose tricks to win.
53. Shelem (شلم) mode – bidding & point-cards.
54. Hokm-e Lazem / Sar Hokm variants.
55. Custom rule toggles – Koot = 2 or 3 pts, Hakem-Koot enabled/disabled, first-to-7 or 5 rounds.
56. Quick Match (auto matchmaking by rating).
57. Private rooms with code/link (Telegram deep-link t.me/bot?startapp=room_XXXX).
58. Play with Telegram friends – invite directly from contact list.
59. Bot/AI opponents – 4 difficulty levels (Novice, Player, Master, Ostad).
60. AI partner fill-in if a player disconnects.
61. Reconnect grace period (60–90s) with a "returning" indicator.
62. Spectator mode – watch friends' tables (with delay to prevent cheating).
63. Ranked ladder with ELO/Glicko rating.
64. Casual unranked tables.
65. Bet tables – coin-stake rooms (100 / 1K / 10K / 100K coin tables).
66. High-roller VIP tables with special felt & entry requirement.
67. Tournaments – Swiss, knockout, weekly, monthly; free and Stars-entry.
68. Team tournaments – register with fixed partner.
69. Daily Challenge – a fixed deal everyone plays (puzzle-style, compare results).
70. Solo puzzle mode – "win this hand as Hakem in X tricks."
71. Practice mode with hints and "undo."
72. Interactive tutorial – step-by-step with Persian miniature narrator.

## 🪙 D. Economy: Coins, Stars, Gems (73–95)

73. Soft currency – Coins (سکه) earned by playing.
74. Premium currency via Telegram Stars (⭐ in-app purchases).
75. Optional third currency – Gems/Firoozeh for exclusive cosmetics.
76. Daily login bonus – 7-day escalating calendar (Haft-sin themed).
77. Hourly free coin chest (Persian treasure box).
78. Win rewards scaled by table stake and Koot bonus.
79. First-win-of-the-day bonus.
80. Streak multiplier – consecutive wins increase coin payout.
81. Lucky wheel (Charkh-e Falak) – daily spin, extra spins with Stars.
82. Coin gifting between friends (with daily cap).
83. Coin packages purchasable with Stars (5 tiers with bonus %).
84. VIP subscription (monthly via Stars) – ad-free, exclusive tables, 2x XP, VIP badge.
85. Bankruptcy relief – small free coins when balance hits 0 (cooldown).
86. Table rake/house cut on bet tables (economy sink).
87. Referral program – both players get coins; tiered bonuses for 5/10/50 invites.
88. Rewarded ads (if permitted) for extra spins/coins.
89. Transaction history screen.
90. Anti-farming detection for coin abuse.
91. Gift codes/promo codes entered in bot or app.
92. Telegram Stars refund handling and receipt messages via bot.
93. Season Pass (Battle Pass) – free & premium tracks with 50 tiers.
94. Limited-time flash sales with countdown.
95. Bundle offers (theme + card back + avatar frame).

## 🛍️ E. Shop & Cosmetics (96–120)

96. Card back skins (50+ designs, rarities: Common → Legendary).
97. ⭐ Full 52-card face themes (each complete deck sold as a set: Ganjifeh, Shahnameh, Qajar, Modern Minimal, Neon Tehran, Calligraphy).
98. Table/room themes (carpets, tile-work, city backdrops).
99. Avatar frames (Eslimi gold, animated fire, Legendary turquoise).
100. Avatars & character skins.
101. Emote packs (regional slang packs).
102. Voice line packs (celebrity-style or accent packs).
103. Trick-win effects (petals, sparks, gold dust).
104. Koot celebration effects (fireworks, dragon, Simorgh flight).
105. Hakem crowns (different royal headpieces).
106. Table props (samovar, hookah, tea set, backgammon board as décor).
107. Card-play trails (particle trails behind flying cards).
108. Profile backgrounds/banners.
109. Name colors & animated nameplates.
110. Chat bubble styles.
111. Loading screen skins.
112. Music packs (traditional, pop-Persian instrumental, lo-fi).
113. Shop preview in 3D – rotate card, see on-table before buying.
114. Try-before-buy for one match.
115. Wishlist with sale notifications.
116. Gift items to friends via Stars.
117. Rarity tiers & collection book (album showing owned %).
118. Limited editions (numbered, e.g., "Nowruz 1404 – #0042/1000").
119. Crafting/duplicate conversion – dismantle duplicates for Gems.
120. Rotating daily shop (4 items refresh every 24h).

## 📈 F. XP, Levels & Progression (121–140)

121. XP per trick, hand, match, and Koot bonus.
122. 100 levels with Persian rank titles: نوآموز → بازیکن → استاد → حاکم → شاه → شاهنشاه.
123. Level-up rewards (coins, cosmetics, titles).
124. Prestige system after level 100 (special border).
125. Achievements (200+): "First Koot," "Hakem for 10 straight hands," "Win with all 2s trump," "Yalda night player."
126. Titles displayed under name (e.g., "Koot Master," "Sarbaz-e Del").
127. Badges for tournaments and seasons.
128. Seasonal leagues – Bronze → Silver → Gold → Turquoise → Diamond → Simorgh.
129. Season-end rewards with rank-exclusive cosmetics.
130. Detailed stats – win rate, Hakem win rate, Koot given/received, favorite trump suit, avg tricks/hand.
131. Partner synergy stats – win rate with each friend.
132. Match history with replay.
133. Head-to-head record vs specific players.
134. Global, country, city, and friends leaderboards.
135. Weekly quests (win 5 hands as Hakem, play 3 games with a friend).
136. Daily missions with streak bonus.
137. Milestone chests (every 10 levels).
138. Skill rating shown with confidence range.
139. "Ostad" verified badge for top 100 players.
140. Hall of Fame page (tournament champions).

## 👥 G. Social & Telegram Integration (141–165)

141. Telegram login auto-auth (initData validation, no signup).
142. Bot commands – /start, /play, /profile, /shop, /daily, /invite, /stats, /leaderboard.
143. Inline mode – share your profile card or a room invite in any chat.
144. Group play – bot creates a table inside a Telegram group; members tap to join.
145. Deep links for rooms, tournaments, shop items, referral.
146. Push notifications via bot – "Your turn," "Friend invited you," "Tournament starts in 10 min," "Daily chest ready."
147. Friends list (Telegram contacts + in-game).
148. Clubs/Guilds (Dowreh / Mahfel) with club chat, club leaderboard, club wars.
149. Club treasury & club tournaments.
150. Fixed partner system – "Yar" pairing with shared partner rating.
151. Table chat with quick phrases & profanity filter.
152. Voice chat option in private rooms (or link to Telegram voice chat).
153. Share results card – auto-generated image (score, Koot, avatars) to Telegram stories/chats.
154. Share replays as GIF/video.
155. Player report & block.
156. Reputation score (fair play, no rage-quit).
157. Telegram Stars gifting of Premium items to friends.
158. Telegram Channel integration – post tournament results & winners automatically.
159. Telegram Stories sharing of achievements.
160. Birthday reward (from Telegram profile or set in-app).
161. Team name & emblem creator for fixed partners.
162. Rematch button with same table.
163. Kick/ban in private rooms (host controls).
164. Room settings – password, min level, stake, rule variants, spectators on/off.
165. Live tournament brackets with spectate links.

## ⚙️ H. Tech, UX Polish & Trust (166–190)

166. Server-authoritative game logic (no client trust) – cards dealt & validated server-side.
167. Provably fair shuffle – publish seed hash before, seed after each hand.
168. WebSocket real-time with <150ms sync; state recovery on reconnect.
169. Anti-collusion detection (same IP/device on one team, suspicious patterns).
170. Anti-bot detection for coin farming.
171. Offline-friendly – vs AI mode works with poor connection.
172. Under 3-second load – asset streaming, compressed textures (KTX2/Basis), lazy 3D loading.
173. Adaptive quality based on device FPS.
174. Telegram theme sync – respects user's dark/light Telegram theme, plus in-game overrides.
175. Telegram MainButton/BackButton usage for native feel.
176. Full-screen & safe-area support (notch-aware).
177. Landscape & portrait layouts.
178. Tablet/desktop Telegram layout with larger table.
179. Accessibility – colorblind-safe suits (red/black + shape hints), large-card option, high-contrast mode.
180. Sound mixer – music, SFX, voices separately.
181. Left-handed mode (hand fan mirrored).
182. Onboarding flow – 60-second tutorial, then first free match.
183. Settings cloud-saved per Telegram account.
184. Multi-device sync (phone ↔ desktop mid-game).
185. Admin panel – ban, economy tuning, live tournament control, shop management.
186. A/B testing & analytics (retention, ARPU, funnel).
187. Rate limiting & DDoS protection.
188. GDPR-style data export/delete.
189. Version update prompt with changelog in Persian.
190. Feedback & bug report button that opens a bot chat.

## 🎁 I. Signature "Wow" Features (191–200)

191. ⭐ Hakem's Choice Theater – when choosing trump, 4 suit tiles rise from the table with a drumroll; the chosen suit's tile lights up and the table felt subtly tints to that suit's color.
192. ⭐ Live Nowruz Event – 13-day Sizdah-be-dar countdown with daily gifts and a special Haft-sin table.
193. ⭐ Yalda Night Marathon – longest night tournament with pomegranate coins.
194. ⭐ "Ostad Commentary" – AI commentator (text/voice) in Persian reacting to plays ("چه بُرشی!").
195. ⭐ Card Museum – 3D gallery of Iranian card history (Ganjifeh, Qajar decks).
196. ⭐ Regional Derby – Isfahan vs Shiraz vs Tabriz city leaderboards, weekly winner city banner.
197. ⭐ Family Table – kid-safe rooms with no chat, no betting.
198. ⭐ Mentor system – high-level players earn coins by partnering with newcomers.
199. ⭐ Signature card – design your own card back (limited editor) and mint a limited number for friends.
200. ⭐ Hokm Story Mode – short campaign through Iranian cities, each with a boss AI (e.g., "Haji Firooz" at Nowruz, "Amoo Nowruz" final boss).

---

## 🛠️ Suggested Tech Stack (from the original blueprint)

| Layer | Choice |
|---|---|
| Mini App | React/Vue + TypeScript, Three.js (or Unity WebGL for heavier 3D) |
| Telegram | Bot API (aiogram/grammY), WebApp SDK, Stars payments |
| Realtime | Node.js/Go + WebSockets (Socket.io / uWebSockets) |
| Game Server | Authoritative room service, Redis for state |
| DB | PostgreSQL (players, economy) + Redis (sessions/matchmaking) |
| Assets | CDN, glTF models, KTX2 textures |
| Infra | Docker/K8s, Cloudflare |

**Implementation notes:** the built project intentionally diverges from this
suggested stack where simpler beats fancier — React 19 + Vite, Express 5 +
Postgres (Drizzle, no Redis), SSE instead of WebSockets, CSS transforms
instead of Three.js, esbuild CJS single service on Railway + Neon. All
divergences are documented in `README.md` §5 and §20.
