# Will Grandma See It?

Paste a link before you send it to the family. The browsers their old computers are stuck on open it for real, and you see what each of them sees.

Built for [Fly.io Hack-mas 2026](https://fly.io/hackmas/).

## Why

Old machines stop getting new browsers. Windows Vista ends at Chrome 49, OS X Mavericks at 67, KitKat tablets at 81 and Windows 7 at 109. Many sites now ship code those browsers cannot read. The person who sent the link never finds out, because it works on their own screen.

On December 30, 2026 the agent opened a few well-known pages:

| Page | What happened | Cause it named | After its repair |
|---|---|---|---|
| excalidraw.com | Blank in Chrome 79 and older | the `??` operator, line 49 of the main script | Works in Chrome 67 |
| pinecone.io | Scripts crash in Chrome 91 and older | static class blocks | Works in Chrome 49, 67 and 81 |
| workos.com | Scripts crash in Chrome 91 and older | `Object.hasOwn()` | Works in Chrome 49, 67 and 81 |
| box.com | Scripts crash in Chrome 84 and older | the `??=` operator | Works in Chrome 81, not in 49 or 67 |

"And older" means the builds it tried. It keeps 25 releases, not all of them, so the real edge can sit between two of them.

## How it works

1. **Record.** Today's Chromium opens the link through a recording proxy.
2. **Replay.** Chromium 49, 67, 81 and 109 are played the same recording, so a difference comes from the browser and not from a changed page. These are the original builds from Google's archive. The oldest ones run inside a Debian from 2017, because they crash on a modern system.
3. **Judge.** Plain rules compare words, pixels and crashes with today's browser, which is opened twice to see how much the page changes on its own. No AI model has a vote.
4. **Search.** If somebody cannot see the page, it tries more releases, three at a time, until it finds the edge.
5. **Blame.** It reads the script at the line where the old browser stopped and works out which feature is too new.
6. **Repair.** It rewrites scripts and styles for that browser and opens the page again. The result is judged by the same rules, and a repair that did not help is reported as such.

## Why it needs Sprites

- **Unpatched browsers and strangers' links** belong on a computer you can throw away. The `old-browsers` Sprite holds no keys and restores its own clean checkpoint after every link. In testing it was back in under 12 seconds.
- **Two Sprites, one private door.** The public `grandma` Sprite reaches the worker through a service grant. The worker has no public address.
- **Both sleep** when nobody is asking.
- **The morning round** (`house/watch.mjs`) is made for a Sprites automation: it wakes, opens the owner's links, compares them with last time and files a GitHub issue through the **GitHub connector**. The token stays in the gateway.

## Limits

These are Linux builds, so fonts differ a little from the real machines. Safari cannot run here, so iPads are not covered. It looks at the first screen for a few seconds and does not press buttons or sign in. Adverts and trackers are left out. Some sites turn robots away, and then it says so.

## Run your own

You need a Fly.io account with an SSH key approved for Sprites.

```sh
export ORG=your-org KEY=~/.ssh/your_key
./sprite.sh ctl sprite create old-browsers --label old-browsers --max-ram-gb 8 --max-cpus 8
./sprite.sh in old-browsers 'mkdir -p looker' && ./sprite.sh push old-browsers looker/setup.sh looker/
./sprite.sh in old-browsers 'bash looker/setup.sh'   # about 3 minutes, 11 GB of browsers
./deploy.sh looker
./sprite.sh ctl sprite create grandma --label house --max-ram-gb 2 --max-cpus 2
./sprite.sh ctl "service-grant create house-to-looker --scope org --service looker --source-label house --target-label old-browsers"
./deploy.sh house
./sprite.sh ctl sprite update grandma --public
```

For the morning round, connect GitHub in the Fly.io dashboard with the name prefix `grandma`, and put `{"repo":"you/your-repo","links":["https://yoursite.com"]}` in `house/data/watch.json`.

`npm test` runs the checks after `npm install` in `looker/`. To work on the page without a Sprite, run `node test/fake-looker.mjs` and start the house with `LOOKER=http://localhost:8091`.

## Credits

Browsers: the [Chromium snapshot archive](https://commondatastorage.googleapis.com/chromium-browser-snapshots/index.html). Repairs: esbuild, Babel, core-js, PostCSS and Lightning CSS. Fonts: Young Serif and Atkinson Hyperlegible (SIL Open Font License). Which machine stopped at which Chrome: [Wikipedia's compatibility table](https://en.wikipedia.org/wiki/Template:Google_Chrome_release_compatibility).

MIT licence. Built with Claude Code.
