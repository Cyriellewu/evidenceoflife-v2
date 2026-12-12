# Claude connector

Let Claude read your day and write to it: add tasks, start and stop the focus
timer, log time you already spent, and save notes. It is a remote MCP server
(`supabase/functions/eol-mcp`) that Claude reaches over HTTPS with a personal
key. Only you can use your key, and it can only touch your own data.

## Set up

1. Mint a key in Evidence of Life: **Profile → Claude connector → Copy key**.
   The key starts with `eolm_` and is shown once. (The Profile row ships in a
   follow-up PR; until then a key has to be created by the owner on the server.)
2. In Claude, open **Settings → Connectors → Add custom connector**.
3. Name: `Evidence of Life`. URL:
   `https://roejikcahklpxjrapkvb.supabase.co/functions/v1/eol-mcp`
4. Under authentication choose **API key** and paste the key. Claude sends it as
   `Authorization: Bearer eolm_...`.
5. Turn the connector on in a chat.

To cut access, revoke the key in the same Profile row. Widget keys (`eolw_...`)
do not work here, and Claude keys do not work in the widget.

## What Claude can do

| Tool | Use |
| --- | --- |
| `list_today` | Today's tasks, plan slots and timers |
| `add_todos` | Add 1 to 20 tasks, optionally with a planned start and duration |
| `start_timer` / `stop_timer` | Time a task live |
| `log_done` | "I did X for 2 hours" (time already spent) |
| `complete_todo` | Check a task off (stops its timer first) |
| `log_moment` | A short note pinned to a time (not time worked) |

Times need a UTC offset (`2026-12-12T15:00:00-05:00`); Claude fills that in from
your time zone. The server never calls an AI model; Claude decides the slots and
durations.

## Example prompts

English

- "Add three things to my afternoon: call the bank, groceries, and a 45 minute
  run at 5pm."
- "Start a timer on my report."
- "I spent two hours on the report this morning, starting at 9."
- "Stop the timer and mark it done."
- "Note that I met Sam for coffee at 10:30."
- "What's left on my list today?"

中文

- "下午加三件事：打电话给银行、买菜，还有 5 点跑步 45 分钟。"
- "给我的报告开始计时。"
- "我今天早上 9 点开始写报告，写了两个小时。"
- "停止计时，并把它标记为完成。"
- "记一下，10:30 和 Sam 喝了咖啡。"
- "我今天还有哪些事没做？"

## Limits and behavior

- The timer cannot see pauses made in the app: `stop_timer` counts wall-clock
  time, capped at 8 hours. Say how long you actually worked if you took breaks.
- If the Evidence of Life app is open on another device it may not refresh
  until you reload; a stop from Claude is not overwritten by the server.
- 60 requests per minute per key (best effort), 32 KB per request.
- Retrying the same add, log or note does not create duplicates.
