# Blood Test Tracker

Upload a blood-test report PDF (or image), let a local Gemma vision model parse the
results, review/edit them, and watch your metrics trend over time. Everything stays
on your machine — the model runs in Ollama, the data lives in your browser's
IndexedDB.

## How it works

1. **Drag in a PDF** (or take a photo of a paper report).
2. `pdfjs-dist` rasterises each page to a JPEG in the browser.
3. Each page image is POSTed to a small Express backend, which forwards it to
   **Ollama** with a strict JSON-extraction prompt asking Gemma to return
   `{tests: [{name, value, unit, refLow, refHigh, note}], reportDate, lab}`.
4. The merged JSON lands in an **editable Review table** — you fix any
   misreads before saving.
5. Saved reports go into **IndexedDB** (Dexie) and the **Trends** tab pivots
   every test by canonical name so you can see one metric over multiple visits.

### Upload + PDF preview

![Upload view with rendered PDF page thumbnails](docs/screenshots/01-upload-thumbnails.png)

The drop zone accepts PDF or image. PDF pages are rasterised client-side
(no PDF parsing happens server-side), so the model sees the same picture
you see.

### Extracting

![Extraction in progress against gemma4:e2b](docs/screenshots/02-extracting.png)

Each page is sent to the selected vision model. The dropdown is auto-populated
with whichever vision-capable Gemma variants Ollama has pulled — pick the
smallest one that gives you acceptable accuracy on your reports.

### Review & edit

![Editable review table with extracted thyroid, protein, bilirubin, B12, vitamin D rows](docs/screenshots/03-review-table.png)

Always review before saving. Local vision models are good but imperfect —
units, decimals, and reference ranges are the easiest things to misread.
Fix wrong values, drop rows you don't want, then save.

### Trends

![Potassium trend chart with 5 data points across 2024–2025](docs/screenshots/04-trends.png)

The Trends view lists every metric across every report, sorted by
"appears in N reports". Click a metric to see its time series. The chart
overlays the reference range (when the model captured it) so out-of-range
values are obvious.

## Stack

- **Frontend:** Svelte 5 (runes), Vite, PDF.js, Dexie, Chart.js
- **Backend:** Node + Express, fetch → Ollama `/api/chat`
- **Model:** Any vision-capable Gemma in Ollama (tested with `gemma4:e2b` and
  `gemma4:e4b`)

## Run it

Prerequisites:

- Node 20+
- Ollama running locally with at least one vision-capable Gemma model:
  ```bash
  ollama pull gemma4:e4b   # ~9.6 GB, good accuracy
  ollama pull gemma4:e2b   # ~7.2 GB, faster, less accurate
  ```

Then:

```bash
npm install
npm run dev
```

This starts the Express backend on **:3001** and Vite on **:5173**. Open
<http://localhost:5173>.

Environment variables (optional):

- `OLLAMA_URL` — defaults to `http://localhost:11434`
- `OLLAMA_MODEL` — defaults to `gemma4:e4b`; the server falls back to the first
  vision-capable model it finds if this one isn't pulled
- `PORT` — defaults to `3001`

## Layout

```
server.mjs                  Express + Ollama proxy, extraction prompt lives here
src/
  App.svelte                Tab shell + SSE-driven server status
  main.js, app.css
  components/
    Upload.svelte           Drop zone, model picker, page thumbnails
    Review.svelte           Editable table + save-to-Dexie
    Reports.svelte          List of saved reports + delete
    Trends.svelte           Metric sidebar + Chart.js line chart
  lib/
    pdf.js                  pdfjs-dist wrapper → JPEG base64 per page
    db.js                   Dexie schema + saveReport/listReports/getTimeSeries
    canonical.js            Test-name normalisation for aggregation
```

## Choosing a model

| Model         | Size   | Per-page time (M-series) | Quality                   |
| ------------- | ------ | ------------------------ | ------------------------- |
| `gemma4:e2b`  | ~7 GB  | ~30–50 s                 | OK for layout; confuses units, occasionally hallucinates rows |
| `gemma4:e4b`  | ~10 GB | ~75–120 s                | Noticeably cleaner; recommended default |
| `gemma4:26b`  | ~18 GB | minutes                  | Best, slow                |
| `gemma4:31b`  | ~20 GB | minutes                  | Best, slow                |

If a report comes out garbled on `e2b`, re-upload and switch to `e4b` — the
prompt is identical, only the model differs.

## Caveats

- **Trust but verify.** Always review extracted values before saving. The
  example dataset showed e2b reading `7.1 g/dL` Total Protein from one column
  and `872 mg/dL` from another on the same page — units matter, the model
  doesn't always notice.
- **Data is local-only.** IndexedDB is per-browser. Clearing site data wipes
  your reports. Export/import is a TODO.
- **Single-user.** No auth, no multi-profile. The whole thing assumes one
  person's reports in one browser.

## License

MIT.
