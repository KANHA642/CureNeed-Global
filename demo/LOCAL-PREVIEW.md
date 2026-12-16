# Offline local previews

Use Node 24 or newer, Git and the project's installed dependencies. In Terminal run

```sh
cd /path/to/project
npm run preview
```

Keep the terminal open until finished. Wait for four PASS lines and Ready.
Open the links below in separate tabs. Click the workspace button on each private preview.

| Preview | Address |
| --- | --- |
| Restricted website | http://127.0.0.1:8740/ |
| Customer | http://127.0.0.1:8741/preview |
| Admin | http://127.0.0.1:8742/preview |
| Student | http://127.0.0.1:8743/preview |

From the same project in a second terminal

- Check all four with `npm run preview -- status`.
- Stop with `npm run preview -- stop` or press Ctrl+C in the original terminal.
- After shutdown or reboot, run `npm run preview` again. Reopen the workspace links to renew sessions.
- If a port is occupied, check status and stop this preview only. Leave unrelated processes alone.
- For an optional automated smoke test, run `node tests/preview.mjs` on a fresh instance. It creates a support ticket, closes it and records lesson progress. Restart afterward for a clean demonstration.

The launcher builds tracked working files in a private directory under ignored
`.sites-runtime/local-preview`. Restart to pick up edits. Add new source files to
the Git index if needed for the snapshot. The launcher never installs packages.
The website uses the restricted local showcase configuration. The three workspaces
share separate in-memory demo storage and use signed sessions with a fresh key
on each start. Browser drafts may persist. Use synthetic data only, preferably
in a private window. Anyone with local machine access can open these roles.
Never forward these ports or publish the generated files. External sign-in,
payments and external communication are outside the offline workflow.
