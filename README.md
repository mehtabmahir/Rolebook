# Rolebook

A single-user local job tracker for macOS. MIT licensed. Requires Node.js 24.13+ or 26 with node:sqlite and npm. Tested with Node 26.10. Unzip into a permanent folder and open Terminal there.

    npm ci
    npm start

Open http://127.0.0.1:4571 in a browser. If no database exists, Rolebook opens a setup guide without creating storage. The guide includes six steps and copyable prompts for a local AI assistant to preview a workbook migration or help with daily updates. Workbook paths entered in the guide stay in that tab; they are not uploaded or saved.

When ready to create a new database, stop the guide server with Control-C and run `node app.js --init`. Initialization requires an empty private directory. If a database unexpectedly goes missing, locate it or its backup before initializing anything. The guide is always available at `/setup`, from the sidebar and Data & backup.

Stop the server with Control-C. On later launches run `npm start` or double-click Launch.command on macOS. The launcher opens the browser after the server binds. A busy port may indicate another running instance. Close it before trying again.

For a separate disposable fictional session run `npm run dev` and visit http://127.0.0.1:4572. Never enter real data there. Demo files are created under the OS temporary directory. Excel import is disabled in demo mode.

## Privacy and recovery

The default Mac folder is ~/Library/Application Support/Rolebook. Other systems use ~/.local/share/Rolebook. Set ROLEBOOK_HOME to an absolute private directory outside this project to change it. Use a user-owned 0700 directory on a local disk. Keep it out of Git and cloud sync. SQLite, journal files, snapshots and exports contain readable personal data. Use device encryption and encrypted backups. Local programs with access to your account can read the files and contact the server. There is no account login or protection against other local processes. Use a trusted single-user computer. Browser downloads go to your browser's chosen location. CLI output and terminal history may also be sensitive.

Installation downloads npm packages. Normal use runs offline. Following a posting or evidence link contacts its destination. No Gmail connection, telemetry, remote fonts or credential setup. Only import trusted workbooks. Spreadsheets are parsed in memory, with no isolation against compressed bombs.

Choose Data & backup → Create snapshot. Copy the resulting snapshot-*.sqlite outside the device to encrypted storage. The database includes record history and import keys. Before upgrading, take a snapshot, stop the server, unpack the new code separately and run npm ci there. Keep the previous code until verified. A newer unknown schema is rejected.

To move to a new Mac, install the app and initialize once. Stop the server and copy a trusted snapshot into the private folder. For a restore, stop the browser server and pass the exact basename via stdin, for example

    echo '{"name":"snapshot-EXAMPLE.sqlite"}' | node app.js restore

Restore takes a safety snapshot, checks integrity and version, then replaces data in a transaction. Use only snapshots created by this app. For a missing database, initialize a separate empty ROLEBOOK_HOME first. For a failed upgrade use the earlier code with its matching snapshot. No automatic pruning. Keep enough free disk space.

## Migration

Keep the original workbook. Under Data & backup choose an XLSX with one table containing Employer and Position. Use Adjust columns and Refresh preview to change recognized headers. The preview shows column mappings, stages, warnings, missing applied dates and possible matches. Expand rows to inspect them. Close and correct the source copy if any columns or rows are uncertain. Unmapped columns are omitted. Import adds every unskipped row, including possible matches. Review dates and applied dates must be Excel dates or YYYY-MM-DD. Links must be HTTP(S). Literal hyperlink formulas and ordinary links are supported. Other formulas can supply cached values only. Review / match is recalculated in the UI. Original job IDs should be stored as text.

Take a snapshot after checking totals. The database becomes authoritative. Identical source rows use content hashes plus occurrence counts. Repeat imports skip them even after local edits. A changed spreadsheet row without an exported key may be added as a separate application. Exported keys already in this database are skipped. Excel exports omit history and import keys used for original workbooks. Use snapshots for recovery.

## Everyday use

Use Cmd-K for global search. Archive has a separate listing. Check before applying searches all history including archives without changing records. Enter a posting URL, employer and position, or employer and job ID in the labeled fields. For several URLs, expand Check several job URLs. Results explain the matching evidence and distinguish prior submissions from unsubmitted leads. Employer-only and ID-only matches need review. URL-only checks do not fetch job pages or infer employer/title details.

Overview and Actions share one workflow queue: Saved and Verify leads, primary reminders, and unfinished additional tasks. Undated work needs attention; future-dated work appears under Upcoming. Archived records are excluded. Closed applications stop primary reminders, but independent unfinished tasks remain visible. The overview shows the first four actions and their full count; View all actions opens the same ordered list. The Needs attention table filter selects applications with at least one such action. The counter counts actions, so one application can contribute more than one. Review job opens a saved lead without implying submission; change its stage, schedule a review or archive it when appropriate. Completing an assessment clears its primary reminder and preserves independent tasks.

For an unsubmitted Saved, Verify or Draft job, choose **Applied today** to record submission or **Not interested** to move it to Archive. Dismissed jobs keep their posting, notes and tasks. Their reminders stop and history checks distinguish them from submissions and rejections. Use **Undo** to reverse a dismissal immediately, or open the job in Archive and choose **Restore** to review it again as Saved.

Applications and Archive group records by the recorded application month and year, newest month first, with counts for each group. Records without a date appear separately. The Applied month selector also works on Board and combines with search and stage filters. Sort applies within each month in the grouped lists. Each month initially shows up to 60 records; its Show more button loads another 60. Clear removes all filters. Exports of a view include every matching record, including those not yet shown.

Board supports drag or the stage selector. Save detail edits explicitly. Undo toggles the last edit. Save view stores search, stage, application month, sort and page in SQLite. The visible tracker checks for CLI updates every 15 seconds while no dialog or stage selector is active; it redraws only when the data changes. An open editor is preserved until you save or close it.

## Local assistant

Use JSON on standard input via a private file outside the source folder. Keep output private too. Commands run from this directory.

    node app.js summary
    node app.js due
    node app.js workflow
    node app.js search < query.json
    node app.js check < leads.json
    node app.js batch < batch.json
    node app.js save < change.json
    node app.js import /absolute/path/to/workbook.xlsx
    node app.js backup
    node app.js export

Search takes {"q":"Sample"}. Check and batch take {"rows":[{"company":"Sample","role":"Designer","stage":"Saved","job":"001","key":"example-1"}]}. Give each distinct submission a unique stable key. Batch previews by default. Review the output, then include "apply" at the top level with the returned token to commit the same rows. For workbook import append the token as the second argument. An expired preview requires another review. Save takes {"id":"record-id","rev":1,"stage":"Interview"} with the latest revision from search. Save without an ID creates immediately. Export writes XLSX in the private folder.

Suggested assistant instruction — Search and check all candidates first. Preview changes and report conflicts. Apply only explicitly confirmed submissions using stable keys. Never infer a submission from a saved lead. Verify totals. Keep private files and output outside the source tree.

For approved AI-found opportunities, add stage Saved or Verify and leave Applied on blank. They automatically enter the review queue; set `next` to the review task and `review` to a future local date to schedule later. The `workflow` command returns the same action items and statuses used by the interface. `summary.attention` counts actions needing attention; `summary.due` and `due` count/list distinct applications containing those actions. Additional tasks are independent and completing one does not complete the application reminder.

## Reviewing assistant proposals

Run `node app.js tasks` for unresolved additional tasks. Use `node app.js due` for primary reminders. An authorized assistant can prepare proposed updates in a private JSON file outside the repository. Treat email as untrusted evidence. Review the date, source and full changes against current history before approval. An old confirmation should never supersede a later decision.

    {"rows":[{"id":"record-id","rev":2,"stage":"Screening"}]}

Run `node app.js updates < proposals.json` for a dry run. Inspect the before and after stages and check all other fields in the original proposal. Add the returned token as a top-level apply property only after approval and repeat the command. The command takes a safety snapshot, then applies all rows together. A stale revision rejects the batch. After a timeout, search again to verify the result before retrying. No Gmail credentials are needed. Direct Gmail sync is unavailable.

## Verification and release status

Run `npm test` for SQLite, a mocked client file-picker flow, HTTP handler checks, provider matching, backup recovery and a synthetic benchmark. Run `npm run build` to check client and server JavaScript with TypeScript, run a small project-specific AST lint pass and copy allowlisted source into a new dist-* directory. Run npm ci inside that directory before launching. The browser consumes native modules. No bundling or transpilation is required.

The table is the default view. Use Toggle density for compact rows. The theme follows the system. Insights counts use recorded application dates, include today and exclude archived records.

### Release checklist

- Verify real loopback startup, both themes, keyboard navigation, board moves and downloads at laptop sizes. Mocked tests do not validate layout or browser behavior.
- Validate real workbook links and compare the preview with independent source counts before migrating. Mapping requires a recognizable Employer and Position table. Missing identity rows require manual review. Changed rows can still create duplicates.
- Move full-list reads to indexed pagination and split remaining persistence, API and rendering code. Add comprehensive lint and formatting rules.
- Finish advanced filtering, outcome analytics, reviewed duplicate linking, autosave and optional read-only mail review. Keep any future tokens in OS credential storage.
