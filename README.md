# Lexos Bot

A small WhatsApp helper for one business number. It does two things:

- When you turn **away mode** on, or the current time is **outside business hours**, people who message you in a **private chat** get one friendly note that you are not online and will reply later.
- When someone uses **@all** (or mentions the whole group) the bot sends **your phone** a short summary: which group, who sent it, and the message text. It goes to ntfy, Telegram and/or WhatsApp, whichever you set up (see "@all alerts" below).

The bot stays linked through WhatsApp Web (Baileys). It is not the official Meta Cloud API.

## Layout

```text
src/
  index.ts                     starts the dashboard and WhatsApp
  app.ts                       Express routes
  config/env.ts                reads .env and rejects bad values
  domain/availability.ts       away mode + business hours
  domain/mentions.ts           decides what counts as @all, and builds the summary
  domain/messageText.ts        pulls text and mentions out of a WhatsApp message
  services/availability.service.ts
  db/mongo.ts                  shared MongoDB connection (only when MONGODB_URI is set)
  store/docStore.ts            saves small JSON documents in MongoDB or DATA_DIR
  store/ownerStatus.store.ts   away mode
  store/replyCooldown.store.ts remembers who already got an away reply
  whatsapp/connection.ts       QR code, login, reconnect
  whatsapp/authState.ts        WhatsApp login stored in MongoDB or auth/
  services/pushAlert.service.ts  ntfy and Telegram alerts
  services/keepAlive.service.ts  keeps a free Render service awake
  whatsapp/inbound.ts          chooses away-reply vs @all alert
  whatsapp/autoReply.ts        sends the away message
  whatsapp/mentionNotify.ts    sends the summary to every alert channel
  whatsapp/groups.ts           group name and member list
  http/                        dashboard, health, and /api
public/dashboard.html          away toggle and QR code
```

If a behavior looks wrong, start in the file that owns that rule:

| What went wrong | Look here |
| --- | --- |
| Replied while you were open, or stayed silent while closed | `src/domain/availability.ts` |
| Away toggle did not stick | `src/store/ownerStatus.store.ts` and `src/http/routes/status.route.ts` |
| Missed an @all, or alerted on a normal mention | `src/domain/mentions.ts` |
| Summary text looks wrong | `src/domain/mentions.ts` |
| Private chat never got a reply | `src/whatsapp/inbound.ts` then `src/whatsapp/autoReply.ts` |
| Owner did not get the summary | the "@all alerts" section below, then `src/whatsapp/mentionNotify.ts` |
| Had to scan the QR code again after a restart | `MONGODB_URI`, then `src/whatsapp/authState.ts` |
| Meeting questions or date reading wrong | `src/domain/meetingDraft.ts`, then `src/whatsapp/meetingFlow.ts` |
| Bot answers (or ignores) plain-word requests | `src/domain/intents.ts`, then `src/whatsapp/conversation.ts` |
| Word of the day or delayed away reply | `src/services/word.service.ts`, `src/services/delayedReply.service.ts` |
| Reading list, selected reading or quiz wrong | `src/domain/reading.ts`, then `src/services/reading.service.ts` |
| Bot silent after being idle | the Railway section above, then `src/whatsapp/connection.ts` (watchdog) |
| QR code or disconnects | `src/whatsapp/connection.ts` |
| The app will not boot | `src/config/env.ts` |

`npm test` checks the hour rules, @all detection, and message reading without logging into WhatsApp.

## Run

Use Node.js 20 or newer.

```powershell
cd $HOME\Lexos_bot
copy .env.example .env
npm install
npm run dev
```

Edit `.env` before you rely on it:

- `OWNER_PHONE` is your WhatsApp number, with the country code. It is used for the login pairing code and, unless `ALERT_PHONE` is set, for WhatsApp copies of @all summaries.
- `API_KEY` protects the dashboard buttons and `/api`.
- `TIMEZONE`, `BUSINESS_DAYS`, `BUSINESS_OPEN`, and `BUSINESS_CLOSE` decide when you are treated as offline. Closing time is not included. If close is earlier than open (for example `18:00` to `02:00`), the window crosses midnight.
- `AWAY_MESSAGE` is the private-chat reply.
- `COOLDOWN_MINUTES` stops the bot from answering the same person again until that many minutes pass.

Open `http://localhost:3000`, enter the API key, and scan the QR code from **WhatsApp → Linked devices → Link a device**. The same code is printed in the terminal. The session is stored in `auth/`, or in MongoDB when `MONGODB_URI` is set.

Away mode is saved in `data/owner-status.json` (or MongoDB). You can also set it without the page:

```powershell
curl.exe -X POST http://localhost:3000/api/away -H "content-type: application/json" -H "x-api-key: change-me" -d "{\"away\":true}"
```

`GET /health` only checks that the process is up. `GET /api/status` needs the API key.

Production-style start, after `npm run build`:

```powershell
npm start
```

Keep this process running on a machine you control. The `auth/` folder is a full login for the linked WhatsApp account. Do not commit `.env` or `auth/`, and do not expose port 3000 on the public internet unless you put your own access control in front of it.

## MongoDB storage (needed on Render)

Render's free web services have no persistent disk: every restart, sleep or
redeploy starts from a clean copy of your repository, so the `auth/` folder
(the WhatsApp login) and `data/` (away mode, meetings) are lost and you have to
scan the QR code again. Set `MONGODB_URI` and the bot keeps all of that in
MongoDB instead:

- `whatsapp_auth` collection: the WhatsApp login (creds and signal keys).
- `app_state` collection: `owner-status` (away mode) and `meetings`.

A free MongoDB Atlas M0 cluster is enough. In Atlas, create a database user and
allow network access from `0.0.0.0/0` (Render's free plan has no fixed outbound
IP), then copy the `mongodb+srv://...` connection string into `MONGODB_URI`.

Moving an existing login: if MongoDB has no login yet and the `auth/` folder
has one, the bot copies the folder into MongoDB on start. So you can run the bot
once on your computer with `MONGODB_URI` set, stop it, and deploy; Render then
uses the same login without a new QR code. Existing `data/*.json` files are read
the same way until the first change is saved to MongoDB.

If WhatsApp logs the bot out, the saved login is deleted automatically and the
dashboard shows a new QR code.

## @all alerts

WhatsApp does **not** notify you about messages sent from your own account,
even into your own "Message yourself" chat. If the bot is linked to the same
number as `OWNER_PHONE`, a WhatsApp summary would arrive silently. Set up at
least one of these:

- **ntfy (free, no account):** install the ntfy app, subscribe to a long,
  hard-to-guess topic name, and set `NTFY_TOPIC` to that name. Anyone who knows
  the topic can read it, so treat it like a password. For a self-hosted or
  protected server also set `NTFY_URL` and `NTFY_TOKEN`.
- **Telegram:** create a bot with @BotFather, send it any message, read your chat
  id from `https://api.telegram.org/bot<token>/getUpdates`, then set
  `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.
- **Another WhatsApp number:** set `ALERT_PHONE` to a number other than the one
  the bot is linked to.

When the WhatsApp target is the bot's own number and a push channel is set, the
silent WhatsApp copy is skipped. If nothing else is set, the bot still writes to
your own chat and logs a warning. @all messages that arrived while the bot was
offline are still alerted, marked "delivered late", up to
`MENTION_MAX_AGE_MINUTES` (default 360).

## Deploying on Render (free plan)

- Build command: `npm ci && npm run build`. Start command: `npm start`.
- Environment: everything from `.env.example`, including `MONGODB_URI` and an
  alert channel. Do not commit `.env` or `auth/`.
- A free service spins down after 15 minutes without incoming HTTP requests;
  the WhatsApp connection is outgoing and does not count. While asleep the bot
  receives nothing. The bot pings its own `RENDER_EXTERNAL_URL/health` every
  `KEEP_ALIVE_MINUTES` (default 10) to stay awake. An outside monitor (for
  example UptimeRobot hitting `/health` every 5–10 minutes) is a good backup.
  Running all month uses about 744 of the 750 free instance hours, so this
  works only for one always-on free service per workspace.
- During a deploy Render briefly runs the old and new instance together. If
  WhatsApp reports the session was opened elsewhere, the bot waits 60 seconds
  before trying again instead of fighting the other copy, and it closes the
  socket cleanly on shutdown.

## Deploying on Railway

- Build `npm run build`, start `npm run start` (Railpack detects both).
- **Set `MONGODB_URI`.** The container has no permanent disk, so without it the WhatsApp login lives
  in a folder that disappears on every restart. The boot box in the deploy logs must say
  `Storage: MongoDB (lexos_bot)`; if it says `local folders` the bot will keep needing a new pairing.
- Service settings: turn **Serverless / App Sleeping off**, keep **one replica**, and use restart policy
  *On failure*. Never run a local copy against the same MongoDB while Railway runs (two copies on one
  session log each other out).
- If a linked bot stays disconnected for 15 minutes the process exits so Railway starts a fresh copy.
  `GET /health` shows `disconnectedSeconds` while the bot is offline.
- Pairing: the bot requests a pairing code and shows it in the logs and on the dashboard. An unfinished
  pairing is discarded on the next start, so a restart before you enter the code no longer causes a
  "logged this bot out" loop.

## Reading group

The group's meeting list is also its reading plan: a meeting's **title is what to read** that day.
These commands only work for the owner (messages sent from the linked phone, or from `OWNER_PHONE`) and
only inside a group.

| Command | What it does |
| --- | --- |
| `!meet today 20:00 Genesis 1-3` | Adds a reading. `YYYY-MM-DD`, `today` and `tomorrow` all work. Anyone in the group can still use `!meet` as before. |
| `!meeting list` | Posts the upcoming readings, numbered, with the current one marked. |
| `!meeting select 2` | Makes number 2 from the last list the group's current reading. |
| `!quiz add Question \| Option A \| Option B \| Option C \| B` | Adds a question to the current reading. 2 to 4 options; the last part is the correct letter. |
| `!quiz list` | Shows the questions (without answers). |
| `!quiz remove 2` | Deletes question 2. |
| `!quiz now` | Posts the questions that were not posted yet. |
| `!quiz answers` | Posts the answers of the questions already posted. |

At `QUIZ_TIME` (default 20:00 in `TIMEZONE`) the bot posts the unposted questions of the current reading,
once per day. If the bot was offline at that moment it still posts, up to 30 minutes late; after that
use `!quiz now`. Questions added after the quiz was posted wait for `!quiz now` or the next evening.
Everything is stored in the `reading-groups` document (MongoDB `app_state`, or `DATA_DIR/reading-groups.json`).

Code: `src/domain/reading.ts` (parsing and message text), `src/services/reading.service.ts` (logic and the
nightly timer), `src/whatsapp/readingCommands.ts` (owner check and replies).

## Meetings in plain words

`!meet` now asks for whatever is missing instead of failing:

- `!meet` asks for the title, date and time. `!meet title: Sync` asks for the date and time. `!meet date: tomorrow time: 3pm` asks for the title.
- `!meet title: Backend Team date: tomorrow time: 3pm` (labels in any order) schedules straight away. The old `!meet 2027-01-15 14:30 Title` form still works.
- In a group you can say it: `Lexos, create a meeting for title: Backend Team`. Only the words **before** `title:` decide that it is a meeting request, so a title such as "Backend meeting" cannot trigger it.
- While the bot waits, the person who started the meeting can just answer ("Backend Team, Friday 3pm"), with no command or bot name. Other members' messages are ignored. It waits 10 minutes; `cancel` stops it.
- Dates and times are read with `chrono-node` (`tomorrow`, `Friday 3pm`, `28 Dec`, `next Monday 9am`) in `TIMEZONE`. Times in the past are refused.
- The confirmation is a card (title, time, who scheduled it, status), quoted to the request with a ✅ reaction. The reminder 30 minutes before is unchanged.

Code: `src/domain/meetingDraft.ts` (reading the text), `src/whatsapp/meetingFlow.ts` (asking and remembering), `src/whatsapp/meetingCommands.ts`.

## Talking to the bot

The bot wakes when a message contains its name (`BOT_NAME`, default Lexos), then reads the rest:

| Say | It does |
| --- | --- |
| `Lexos, give me John 3:16` | KJV verse (any reference, also ranges). |
| `Lexos, a verse about hope` | A hand-picked KJV verse for the topic (hope, love, faith, peace, strength, fear, forgiveness, wisdom, joy, prayer, comfort, trust, thanks). The list is `src/domain/verses.ts`. |
| `Lexos, a Christmas wish` | A Christmas greeting with the sender's name and a Christmas verse. |
| `Lexos, word of the day` | The current word of the day. |
| `Lexos, roast Tunde birthday` | Same as `!roast`. |
| `Lexos, create a meeting ...` | The meeting flow above. |
| `hello Lexos` | A greeting and a short list of what it can do. |

A message that only mentions the name in passing ("I told Lexos about it") gets no answer. A mistyped command (`!biblle`) gets "Did you mean !bible?". Replies are quoted and show "typing..." first. Adding an intent: `src/domain/intents.ts` (detect) and `src/whatsapp/conversation.ts` (answer).

## Roast

`!roast @Tunde birthday`, `!roast @Ada christmas`, `!roast @Chi win`. Tagging someone really mentions them. Without an occasion it picks one. The templates (playful, never mean) are in `src/domain/roast.ts`; edit them freely.

## Word of the day

You write the words, the bot posts them (group admin only):

| Command | What it does |
| --- | --- |
| `!word add Resilience \| Recovering quickly from setbacks` | Adds a word to the queue. |
| `!word list` | Shows what is queued. |
| `!word now` | Posts the next word in this chat. |
| `!word here` / `!word stop` | Starts or stops the daily post in this group. |

At `WORD_TIME` (default 08:00) the next queued word goes to every group that ran `!word here`, once a day (up to 30 minutes late after a restart). If the queue is empty nothing is posted and a warning is logged, so keep a few words queued.

## Away reply after a delay

If someone writes to you in a private chat and you do not answer within `REPLY_DELAY_HOURS` (default 5), the bot sends one polite message (`DELAYED_REPLY_MESSAGE`). Replying from your phone cancels it. Notes:

- It only runs when you count as available. When away mode is on or you are outside business hours, the existing immediate away reply is used instead.
- WhatsApp does not tell the bot when you *read* a chat, so only **replying** cancels it.
- The timer is kept in MongoDB, so restarts do not lose it. A reply that became due more than 12 hours ago (the bot was off) is dropped, and nobody gets two away messages inside the normal cooldown.
- Group chats are never auto-replied to. `REPLY_DELAY_HOURS=0` turns the feature off.

## "Waiting for this message"

When a member's phone shows "Waiting for this message" under a bot reply, that phone could not decrypt it and asked WhatsApp to send it again. The bot now remembers its recent messages (`src/whatsapp/sentStore.ts`) so it can answer that request. If it keeps happening:

- Make sure only ONE copy of the bot uses the session (stop the local one while Railway runs). Two copies corrupt the encryption keys.
- After a lot of pairing loops the saved keys can be damaged. Unlink the bot in WhatsApp (Linked devices), clear the bot's auth data in MongoDB, redeploy and pair once, fresh.

## Behavior worth knowing

- Automatic replies go to **private chats only**. Group messages do not get the away text.
- The account is unavailable when away mode is on **or** the clock is outside business hours.
- The linked device does not force your WhatsApp presence to "online".
- An @all is either the words `@all` / `@everyone`, or a mention of every other member of the group.
- The summary is the message itself, with mention tokens removed and long text shortened. It does not call an AI model.
- Commands typed from your own phone (the linked number) work too. Messages the bot itself sends are ignored, and messages older than two minutes get no replies so a reconnect does not answer a backlog. Only the @all alert still runs for those.

## KJV Bible verses

The bot uses [Bible-API.com](https://bible-api.com/) without an API key.
Set these values in `.env` and restart the bot.

```env
BIBLE_API_URL=https://bible-api.com/
BIBLE_TRANSLATION=kjv
```

In a private chat or group, send `!bible John 3:16` or
`@bible John 3:16`. Use `!bible` for help. Full English book names and
three-character book IDs are supported. Same-chapter ranges such as `!bible John 3:16-19` are supported, up to 20 verses per request.
Normal away replies and group mention alerts continue to work for other messages.
Successful lookups are cached for one hour. Network access is required for new lookups.
The public API has rate limits and does not guarantee uptime.

## Help and group meetings

Send `!help` in a private chat or group for the bot guide.

In the group where you want the announcement, send
`!meet 2027-01-15 14:30 Weekly planning`. The bot announces the meeting
and posts a reminder in that group 30 minutes before it starts. If you
schedule it less than 30 minutes ahead, the reminder is posted on the next
timer check. Use `!meet list` to see upcoming meetings in the group.

Times use the `TIMEZONE` setting in `.env` and 24-hour clock format.
Meetings are stored in `DATA_DIR/meetings.json`, or MongoDB when `MONGODB_URI` is set. The bot must be running
and connected to post reminders. After a restart it resumes pending reminders
for meetings that have not started. These are local alarms and do not
create Google Calendar events. Group posts do not individually tag members.
