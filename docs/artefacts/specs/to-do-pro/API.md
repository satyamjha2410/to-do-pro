# to-do-pro API

All endpoints are JSON under `/api`; dates use `YYYY-MM-DD`. Invalid dates and invalid numeric values return `400 {"error":"..."}`.

| Method | Path | Request / response |
|---|---|---|
| GET, POST | `/tasks?date=DATE`, `/tasks` | List day tasks; create `{date,title}`. A task has `id,date,title,done,position,carried_over,created_at,completed_at`. |
| PATCH, DELETE | `/tasks/:id` | Update any of `{date,title,position,done}`; delete. Setting `done` manages `completed_at`. |
| POST | `/tasks/reorder` | `{date,ids}` updates list positions. |
| POST | `/tasks/carry-over` | `{date}` copies the most recent earlier unfinished tasks once; returns `{copied,sourceDate?}`. |
| GET, PUT, DELETE | `/weight?from=DATE&to=DATE`, `/weight/:date` | Range list; upsert `{value}`; clear day's value. |
| GET, POST | `/meals?date=DATE`, `/meals` | List; create `{date,name,kcal}`. |
| PATCH, DELETE | `/meals/:id` | Update `{date?,name?,kcal?}`; delete. |
| GET, POST | `/medicines`, `/medicines` | List all; create `{name}`. |
| PATCH, DELETE | `/medicines/:id` | Rename/archive `{name?,archived?}`; delete. |
| GET, PUT | `/medicines/day/:date`, `/medicines/:id/logs/:date` | Day list includes `taken`; upsert `{taken:boolean}`. Archived medicines remain visible for logged history. |
| GET, POST | `/study/subjects`, `/study/subjects` | List/create subjects (`{name}`). |
| GET, POST | `/study/logs?date=DATE`, `/study/logs` | List; create `{date,subject_id,minutes,note?}`. |
| PATCH, DELETE | `/study/logs/:id` | Update `{date?,subject_id?,minutes?,note?}`; delete. |
| GET, PUT | `/day-notes/:date` | Get default `{date,body:""}`; upsert `{body}`. |
| GET, POST | `/notes?q=TEXT`, `/notes` | Search/list; create `{title,body}`. |
| PATCH, DELETE | `/notes/:id` | Update `{title?,body?}`; delete. |
| GET, PUT | `/settings` | Get settings; update any `{calorie_goal,weight_unit:"kg"|"lb",theme:"light"|"dark"|"system"}`. |
| GET | `/stats?from=DATE&to=DATE` | `{weight,calories,study,streaks}` chart and heatmap data. Streaks use all history up to `to` (treated as today); heatmap `days` are limited to the range. Medicine days with no active medicines are neutral. |
| GET, POST | `/backup/export`, `/backup/import` | Versioned full export (`{version:1,...tables}`); validated atomic import. |
