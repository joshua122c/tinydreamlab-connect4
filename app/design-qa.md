**Findings**
- No actionable P0/P1/P2 issues remain for the current iteration.

**Open Questions**
- The prototype keeps a small visible home shortcut on the game screen. This is a deliberate navigation affordance for the interactive prototype and can be removed if exact visual fidelity is preferred.
- The board and vertical spacing are slightly more compact than the reference so the full playable state, status card, and three action buttons fit inside a 390 x 844 mobile viewport without scrolling.
- The fixed 1-7 column hit row above the board was removed again for a cleaner game screen; players place discs by tapping the board column itself.

**Implementation Checklist**
- Source visual truth path: `C:\Users\Fung\Documents\Codex\2026-07-02\v0-1-1-connect-four-online\app\public\assets\selected-style-reference.png`
- Implementation screenshot path: `C:\Users\Fung\Documents\Codex\2026-07-02\v0-1-1-connect-four-online\work\iteration-arrow-final.png`
- Full-view comparison evidence: latest browser screenshot at `C:\Users\Fung\Documents\Codex\2026-07-02\v0-1-1-connect-four-online\work\iteration-arrow-final.png`
- Viewport: 390 x 844.
- State: default local two-player MVP game screen, empty 7 x 6 board, player A's turn, elapsed seconds display, no fixed 1-7 column hit row.
- Fonts and typography: passed. Rounded, bold Traditional Chinese UI hierarchy matches the casual mobile-game direction; text fits in buttons and panels.
- Spacing and layout rhythm: passed. All primary gameplay controls fit in one mobile viewport; board, arrow hint, status, and action row remain stable.
- Colors and visual tokens: passed. Mint surface, cobalt board, red/yellow discs, and teal/yellow/red controls align with the selected style.
- Image quality and asset fidelity: passed. Logo and player avatars are real raster assets extracted from the selected reference; icons come from `react-icons`.
- Copy and content: passed. Core visible labels use Traditional Chinese and match the planned game flow.

**Patches Made Since Previous QA Pass**
- Prepared frontend builds for the target domain path `https://games.tinydreamlab.com/connect4`.
- Added `VITE_BASE_PATH` support in Vite so production can build under `/connect4/`.
- Added `npm run build:connect4`, which builds the Cloudflare Pages shape into `dist/connect4` and writes root-level `dist/_redirects`.
- Added `wrangler.jsonc` for Cloudflare Pages output directory configuration.
- Added a launch checklist with exact frontend/backend platform fields and post-deploy smoke checks.
- Added a Node `>=20` engine hint for deployment platforms.
- Added `npm run deploy:check`, which runs tests, builds the backend server bundle, builds the `/connect4/` Cloudflare Pages output, and verifies required deploy files.
- Added `npm run check:server` to start the compiled backend bundle and verify `/health` before deployment.
- Changed production `npm start` to run the compiled backend bundle from `server-dist/index.js`, avoiding direct `.ts` execution on Node 20+ deployment platforms.
- Added `.nvmrc` and `.node-version` with Node 20 for deployment platforms.
- Added a root `render.yaml` backend deployment blueprint for `tinydreamlab-connect4-api`.
- Clarified that production platforms usually provide `PORT`; `CLIENT_ORIGIN` is the key required backend environment variable.
- Removed the local Windows npm cache path from `.npmrc` so deployment platforms can install dependencies normally.
- Added a root README with local startup, deploy check, and target domain notes.
- Updated logo and avatar URLs to respect Vite's base path instead of hard-coding `/assets/...`.
- Updated deployment notes for Cloudflare Pages frontend hosting and a separate Socket.IO backend at `connect4-api.tinydreamlab.com`.
- Added deployment readiness notes for frontend/backend hosting, environment variables, health checks, and post-deploy QA.
- Added `.env.example` for `VITE_SOCKET_URL`, `PORT`, and `CLIENT_ORIGIN`.
- Added configurable Socket.IO CORS via `CLIENT_ORIGIN`; local testing can remain open with `*`, while production can restrict to the deployed frontend URL.
- Added `npm start` for backend deployment platforms that expect a standard start command.
- Added a root `.gitignore` for generated build output, dependencies, local env files, and logs.
- Revised the opening flow so the home screen acts as a cheerful game menu instead of a setup form.
- Removed player-name inputs from the home screen; names now appear inside the relevant mode setup flow.
- Added a dedicated local two-player setup screen with player A/player B names before starting.
- Added player-name input to AI setup, and a nickname field to online setup.
- Kept the home screen visually game-like with a bright board preview, red/yellow pieces, and large mode buttons.
- Locked the current first-move rule for this pass: local player A starts, AI mode player starts, online room creator starts as red.
- Removed the home-screen notice bar so the first screen stays focused on the board preview and mode choices.
- Added an online room first-player option: the creator can choose either "I start" or "opponent starts" before creating the room.
- Room codes are normalized to uppercase on both client and server, so lowercase and uppercase input behave the same.
- Verified the live online server: creator chose opponent starts, joined with lowercase room code, guest received red first-player seat and placed the first disc.
- Replaced the online first-player segmented control with a single `交換先手` button.
- Local two-player games now show `交換先手` in place of undo before the first move only.
- Online rooms now let the host use `交換先手` in the waiting room or before the first move; guests only see the resulting turn order.
- New local games and online restarts now carry over the previous game's first-player setting unless it is swapped again before the first move.
- Verified online swap-first flow: host swapped first player, guest placed the first disc, restart preserved the swapped first player.
- Added Phase 3A online two-player MVP with a small Express + Socket.IO server.
- Added online room creation, room-code joining, two-player waiting state, and authoritative server-side move validation.
- Online room state now syncs board, current turn, last move, winner, draw state, and player names back to both clients.
- Added a `線上對戰` entry from the home screen and a simple mobile-first online lobby for create/join/leave.
- Online games now support undo requests with opponent approval, surrender, rematch, sharing invite links, peer-left notices, and basic reconnect handling.
- Verified automated coverage: 15 Node tests pass.
- Verified production build with Vite.
- Verified online smoke test: simulated two clients created a room, joined, dropped in column 4, and received synchronized room state.
- Added Phase 2 single-player VS AI mode while preserving the existing local two-player MVP flow.
- Added AI difficulty selection for easy, medium, and hard before starting a single-player match.
- Easy AI chooses a random valid column; medium AI takes immediate wins and blocks direct player wins; hard AI uses a depth-limited minimax search with board scoring.
- Reused the existing board, falling-disc animation, turn banner, result panel, and match record flow for AI games.
- AI games record as `人機對戰`; local games record as `雙人對戰`, with old saved record labels normalized on load.
- AI mode undo now follows the planned rule: one undo removes the AI's last move plus the player's last move, then returns to the player.
- Verified automated coverage: 15 Node tests pass, including 4 AI decision tests plus the existing core board tests.
- Verified production build after AI changes.
- Added a locked end-of-game flow for local two-player MVP: victory, draw, and surrender now transition to a result panel instead of leaving the player to infer what happened next.
- Completed games are now saved from a centralized game-status effect with a duplicate guard, so a finished game is recorded immediately and only once.
- The end panel shows the result, confirms the match was saved, and includes move count plus match duration.
- After a game ends, the destructive bottom action row is replaced by three next-step buttons: new game, view records, and return home.
- New game no longer asks for confirmation after a match has already ended; in-progress new game still keeps the confirmation flow.
- Verified in a 390 x 844 browser viewport using a 7-move horizontal win: board locked after victory, result panel appeared, and the records page showed the saved match.
- Removed the decorative status-card dots because they were ambiguous and could be mistaken for score, rounds, or lives.
- Status card is now a simpler icon + text layout focused on match status and the last move/result.
- Added an in-game confirmation sheet for the three destructive bottom actions: undo, surrender, and new game.
- The action buttons now open confirmation first, with cancel/confirm choices, to reduce accidental taps on mobile.
- Removed the fixed 1-7 column hit row above the board to simplify the game screen while preserving board-column click/tap placement.
- Verified by source scan that `column-hit-row` no longer appears in app source.
- Converted the playable app path from JSX prototype code to TypeScript modules: `App.tsx`, `components/Board.tsx`, `gameLogic.ts`, `storage.ts`, and `main.tsx`.
- Extracted pure local-game logic for board creation, dropping discs by column, winner/draw checks, valid columns, undo, surrender, reset, and local turn switching.
- Scoped the MVP to local two-player play; AI and online buttons are non-functional "later" prompts rather than half-built flows.
- Added player A/B name inputs, localStorage persistence, default fallbacks, and a records page backed by the latest 20 local matches.
- Added Node tests for horizontal, vertical, both diagonal wins, draw, full columns, undo, surrender, and reset.
- Verified at 390 x 844: app width and body scroll width are both 390, board has 42 cells, and the compact column hit row has 7 buttons.
- Verified in browser: clicking a column creates one nested falling disc, keeps the board at 42 cells, commits the move, switches turns, supports undo/surrender/reset, and creates a records-page entry.
- Removed the visual dimming during drop animations: board cells now stay at full opacity even while disabled for input locking.
- Verified in browser during the animation: all 42 cells were disabled for safety, but their computed opacity stayed `1`, and board opacity stayed `1`.
- Fixed the drop-animation layout bug where the falling disc briefly became a 43rd grid item and visually created an extra board row.
- The falling disc now renders inside the target cell as an absolute overlay, so the board stays at 42 cells throughout the animation.
- Verified in browser during the animation: direct board cells stayed 42, direct falling-disc grid items stayed 0, board height stayed 327px, and the move committed after the animation.
- Restored desktop left-click placement by keeping mouse input on the normal hover/click path; pointer capture is now reserved for touch/pen preview tracking.
- Verified desktop left-click in the browser: clicking a board cell creates one falling disc, then commits the red disc count from 8 to 9 after the drop animation.
- Refined mobile touch placement to separate preview from confirmation: a short tap on a column places the disc, while a press-and-drag only previews the arrow and cancels on release.
- Added a small movement threshold so natural finger jitter still counts as a tap, but sliding across columns will not accidentally drop a disc.
- Reworked board touch tracking for Android-style interaction: the board captures the active pointer after finger down, updates the column arrow from finger coordinates during movement, and clears it on release/cancel/outside-board movement.
- Set `touch-action: none` and `user-select: none` on the board and cells so mobile browsers do not treat horizontal finger movement as page gesture handling.
- Preserved desktop mouse-over behavior while adding mobile press-drag-release behavior.
- Verified in a 390 x 844 viewport: initial arrow count 0, board contact arrow count 1, moving across the board keeps arrow count 1 and changes slot, leaving board returns arrow count 0.

**Earlier Arrow Patches**
- Removed the default column arrow on initial page load.
- Changed the column arrow behavior so it appears only while the pointer/finger is over the board, and disappears on leave, touch end, pointer up, or if the pointer moves outside the board grid.
- Verified the behavior in a 390 x 844 viewport: initial arrow count 0, board contact arrow count 1, after leaving board arrow count 0.

**Earlier Interaction Patches**
- Removed the lower column rail from the game screen.
- Added a red/yellow column arrow above the board that follows pointer/focus column state.
- Added an animated falling disc overlay before committing each move to the board.
- Locked board input while a disc is falling, and made AI/timeout moves use the same animation path.
- Started a LAN preview server for Android phone testing on port 5174.

**Earlier Patches**
- Removed the dedicated top navigation row from the game screen to restore a one-screen arcade layout.
- Reworked the column rail so numbers 1-7 render clearly inside circular buttons.
- Cleaned the logo crop background to avoid a visible rectangle.
- Moved the last-move highlight to the central red disc to match the selected reference.
- Rebuilt successfully with Vite after the final changes.

**Follow-up Polish**
- P3: remove or hide the small home shortcut if the game screen should match the reference image exactly.
- P3: enlarge the board slightly if a later layout moves secondary navigation off the first screen.
- P3: tune the fall duration and easing after real Android touch testing.

final result: passed
