# Rolebook

A single-user local job tracker for macOS. MIT licensed. Requires Node.js 24.13+ or 26 with node:sqlite and npm. Tested with Node 26.10. Unzip into a permanent folder and open Terminal there.

    npm ci
    node app.js --init

Open http://127.0.0.1:4571 in a browser. Stop with Control-C. On later launches run `npm start`. Initialization requires an empty private directory for a new database. If the file goes missing, check the location before doing anything else. A busy port may indicate another running instance. Close it before trying again.

For a separate disposable fictional session run `npm run dev` and visit http://127.0.0.1:4572. Never enter real data there. Demo files are created under the OS temporary directory. Excel import is disabled in demo mode.

## Privacy and recovery

The default Mac folder is ~/Library/Application Support/Rolebook. Other systems use ~/.local/share/Rolebook. Set ROLEBOOK_HOME to an absolute private directory outside this project to change it. Use a user-owned 0700 directory on a local disk. Keep it out of Git and cloud sync. SQLite, journal files, snapshots and exports contain readable personal data. Use device encryption and encrypted backups. Local programs with access to your account can read the files and contact the server. There is no account login or protection against other local processes. Use a trusted single-user computer. Browser downloads go to your browser's chosen location. CLI output and terminal history may also be sensitive.

Installation downloads npm packages. Normal use runs offline. Following a posting or evidence link contacts its destination. No Gmail connection, telemetry, remote fonts or credential setup. Only import trusted workbooks. Spreadsheets are parsed in memory, with no isolation against compressed bombs.

Choose Data & backup → Create snapshot. Copy the resulting snapshot-*.sqlite outside the device to encrypted storage. The database includes record history and import keys. Before upgrading, take a snapshot, stop the server, unpack the new code separately and run npm ci there. Keep the previous code until verified. A newer unknown schema is rejected.

To move to a new Mac, install the app and initialize once. Stop the server and copy a trusted snapshot into the private folder. For a restore, stop the browser server and pass the exact basename via stdin, for example

    echo '{"name":"snapshot-EXAMPLE.sqlite"}' | node app.js restore

Restore takes a safety snapshot, checks integrity and version, then replaces data in a transaction. Use only snapshots created by this app. For a missing database, initialize a separate empty ROLEBOOK_HOME first. For a failed upgrade use the earlier code with its matching snapshot. No automatic pruning. Keep enough free disk space.

## Migration

Keep the original workbook. Under Data & backup choose an XLSX with one table containing Employer and Position. The preview shows column mappings, stages, warnings, missing applied dates and possible matches. Expand rows to inspect them. Close and correct the source copy if any columns or rows are uncertain. Unmapped columns are omitted. Import adds every unskipped row, including possible matches. Review dates and applied dates must be Excel dates or YYYY-MM-DD. Links must be HTTP(S). Literal hyperlink formulas and ordinary links are supported. Other formulas can supply cached values only. Review / match is recalculated in the UI. Original job IDs should be stored as text.

Take a snapshot after checking totals. The database becomes authoritative. Identical source rows use content hashes plus occurrence counts. Repeat imports skip them even after local edits. A changed spreadsheet row without an exported key may be added as a separate application. Exported keys already in this database are skipped. Excel exports omit history and import keys used for original workbooks. Use snapshots for recovery.

## Everyday use

Use Cmd-K for global search. Archive has a separate listing. Check before applying searches all history including archives. Paste a URL or tab-separated rows. A matching posting may be a saved lead. Check its stage. Repeat employers alone do not mean prior submission. Board supports drag or the stage selector. Save detail edits explicitly. Undo toggles the last edit. Completing an assessment clears its current reminder. Earlier details remain in history. One next action per record. Reload after CLI changes.

## Local assistant

Use JSON on standard input via a private file outside the source folder. Keep output private too. Commands run from this directory.

    node app.js summary
    node app.js due
    node app.js search < query.json
    node app.js check < leads.json
    node app.js batch < batch.json
    node app.js save < change.json
    node app.js import /absolute/path/to/workbook.xlsx
    node app.js backup
    node app.js export

Search takes {"q":"Sample"}. Check and batch take {"rows":[{"company":"Sample","role":"Designer","stage":"Saved","job":"001","key":"example-1"}]}. Give each distinct submission a unique stable key. Batch previews by default. Review the output, then include "apply" at the top level with the returned token to commit the same rows. For workbook import append the token as the second argument. An expired preview requires another review. Save takes {"id":"record-id","rev":1,"stage":"Interview"} with the latest revision from search. Save without an ID creates immediately. Export writes XLSX in the private folder.

Suggested assistant instruction — Search and check all candidates first. Preview changes and report conflicts. Apply only explicitly confirmed submissions using stable keys. Never infer a submission from a saved lead. Verify totals. Keep private files and output outside the source tree.

## Verification and remaining work

Run npm test for isolated SQLite, workbook, HTTP handler and benchmark tests. npm run typecheck checks the server. npm run build and npm run lint perform syntax checks on the native modules. No compilation or bundling is needed. Browser rendering and real network startup still need validation. Saved views, multiple tasks, advanced reporting, fuzzy matching, Gmail and interactive column remapping are pending.
