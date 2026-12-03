# WORDOPOLIS — Session 2 handoff

The static game is in `game/index.html`, `game/style.css`, `game/game.js`, and `game/words.js`. All four were authored in this session. `index.html` and `game.js` were revised in separate later tool messages. The freshness anchor was quoted in a tool result before the first write.

## Delivered

- Menu with four character introductions, Play, How to Play, sound, and saved-game continuation.
- A house-rules screen, game table, round ledger, and game-over standings with restart.
- Twenty-eight spaces, twenty letter deeds, four players starting at $1,500, passing START, purchases, rent, taxes, jackpot, bankruptcy, and a thirty-round limit.
- All ten twists: word-length movement, rare-letter scores, complete word sets, Word Jail, ten-second Fate challenges, rare-letter auctions, fifteen-second deed duels, a moving letter market, targeted word-set steals, and three-word combo bonus turns.
- Keyboard and mouse letter entry, blank-letter selection, word and destination previews, tile shuffle, passing, bail, deed inspection, building and selling, market purchases and sales, rival speed controls, pause, and local saving.
- All thirty-five existing Blender PNGs used by the game. Their SHA-256 values still match `asset-manifest.json`.
- A single shared dictionary containing 6,500 unique words, each 3–8 letters. `words.js` is 41,202 bytes. Racks, computer words, challenges, and duels use this dictionary; the bag has the standard 100-tile letter distribution, including two blanks.

## Board geometry and rules choices

The game embeds the exact twenty-eight `center_px` pairs from `board-layout.json` and scales them with the displayed 1280 × 720 board. The original render assigned four spaces to each set. The game assigns the required letter counts instead: CAT has three, MOON four, STAR four, WIND four, and LIGHT five. Small set-stripe overlays correct the four boundary spaces while preserving the board PNG and its geometry.

Set colour remains on the tile. Ownership is a thick player-colour border plus a matching corner flag. Houses stay green; the fourth upgrade uses the red hotel PNG. Full sets double rent. Building costs are $50 / $75 / $100 / $125 / $150 for CAT / MOON / STAR / WIND / LIGHT.

Wealth in the round ledger and final standings is cash plus original deed prices plus building costs. A bill automatically sells buildings and then deeds at half price when cash is short. A player is bankrupt only if they still cannot cover the bill. An exact payment that leaves zero cash does not eliminate the player.

A duel stakes one deed from each player; both use the same rack, and only word length decides. A tie keeps both deeds. Steals require targeting a rival deed and playing a word containing all the letters of its set word, including both O tiles for MOON. Buildings stay with transferred deeds.

The market permits one transaction per turn. Buying replaces one tile at the displayed price. Selling pays half the old tile's market price and draws a random replacement. Auctions open after rounds 5, 10, 15, 20, and 25, awarding a guaranteed rare letter in the winner's next rack. Round 30 proceeds directly to final standings because no further rack is dealt.

Saving checkpoints occur at turn starts, after optional deed/market/duel actions, and at round summaries. Reloading during movement returns to the last checkpoint. Pausing and returning through the menu retains the live turn in memory. Challenge clocks pause while the browser tab is hidden.

## Muse playtest and screenshot handoff

No server, browser playtest, screenshots, commits, pushes, or git commands were run in this session. Visual appearance and live browser behaviour still need Muse's playtest.

The normal entry opens the menu. `?view=rules` opens the real rules screen; `?view=play&seed=34497410` starts a real game with a repeatable random seed. These routes do not stage ownership or fabricate results.

Useful opening words from the first rack include STAR, CATER, and CAT. STAR moves four spaces to the T of CAT and offers the first deed purchase. CAT moves three spaces to a Fate Card. Type a word and press Enter, or click tiles. Click the blank to choose its letter. Click a selected tile to remove it from the word. `?` opens rules; Escape pauses. The header's 1× button cycles rival speed up to 3×.

For four screenshots, use the game table with a typed valid word, the rules screen, the menu, and a naturally reached round ledger or final result. After a human move, the rivals finish their turns and the round ledger opens automatically. Continue playing or use Pass ($15) to progress; no fake screenshot state is shipped.

## Entrypoint and verification

`main.ts`, `serve.ts`, and `vendor/makefun-game.ts` were copied from the specified kit through the file editing tool. The vendor library and `serve.ts` remain byte-for-byte identical to the starter. The only entrypoint change is the requested `dirname(fileURLToPath(import.meta.url))` base path. It retains the kit's copying of `game/` and `screenshots/` to the output directory and dossier generation. Dossier execution is deferred until Muse supplies the real screenshots.

Verification is restricted to Node syntax checks and file checks, as requested. Both `node --check game/game.js` and `node --check game/words.js` passed. File checks confirmed HTML references, unique DOM IDs, dynamic dialog targets, local-only runtime references, exact layout coordinates, the five correct letter sets and eight special spaces, dictionary uniqueness and lengths, all asset hashes, balanced CSS braces, and file/path/byte limits.

The completed inventory and final total are printed in the session's final verification tool result.
