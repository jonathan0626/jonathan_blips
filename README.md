<picture>
  <source media="(max-width: 640px)" srcset="./docs/images/cover-mobile.webp">
  <img src="./docs/images/cover.webp" width="100%" alt="Map Blips for FiveM">
</picture>

<p align="center">
  <a href="#install">Install</a> &nbsp; · &nbsp;
  <a href="#controls">Controls</a> &nbsp; · &nbsp;
  <a href="#configure">Configure</a> &nbsp; · &nbsp;
  <a href="#verify">Verify</a>
</p>

Six locations, one client-side resource. Open `/blips` to browse nearby places by category, check the bearing and send a destination to the in-game GPS. The Traditional Chinese directory works without a framework, database or build step.

<picture>
  <source media="(max-width: 640px)" srcset="./docs/images/directory-mobile.webp">
  <img src="./docs/images/directory.webp" width="100%" alt="Traditional Chinese waypoint directory with category tabs, six locations sorted by distance and a selected destination">
</picture>

## Install

1. [Download the resource](https://github.com/jonathan0626/jonathan_blips/archive/refs/heads/main.zip) and extract it as `resources/[local]/jonathan_blips`. The folder should contain `fxmanifest.lua` directly.
2. Review the six server-specific locations in [config.lua](./config.lua). Replace them with your own coordinates as needed.
3. Add `ensure jonathan_blips` to `server.cfg` and start the server. On a running server, run `refresh` followed by `ensure jonathan_blips` in the server console.

## Controls

| Action | Input |
| --- | --- |
| Open the directory | `/blips` |
| Filter places | Choose a category or **全部** for all locations |
| Select a destination | Click a row or pin, or use <kbd>↑</kbd> and <kbd>↓</kbd> |
| Recalculate from your current position | <kbd>R</kbd> or **更新位置** |
| Set the GPS waypoint | **設定導航** |
| Close and keep the current waypoint | <kbd>Esc</kbd> or **×** |

**Moving while the directory is open?** Press <kbd>R</kbd> to update the straight-line distances, compass directions and diagram. The list sorts nearest first, keeping your category and destination selected even when another place moves to the top. Only **設定導航** changes the GPS waypoint.

The client reads your position on open and on request, with no background polling. Narrow windows hide the diagram and keep the list and controls in view. If an action times out after five seconds, you can retry or close the directory.

## Configure

Add an entry inside `Config.blips` and run `restart jonathan_blips` after saving.

```lua
{
    title = '集合點', category = '協會', icon = 'pin',
    id = 1, colour = 3, scale = 0.8,
    place = vector3(215.8, -810.1, 30.7),
},
```

| Setting | Effect |
| --- | --- |
| `Config.command` | Use a name without a slash, or set it to `false` for map markers only. |
| `id`, `colour`, `scale` | Choose a [FiveM sprite and colour](https://docs.fivem.net/docs/game-references/blips/) and a positive scale. |
| `title`, `category` | Map titles preserve GTA colour codes. The directory strips them and groups uncategorized places under **其他**. |
| `icon` | Choose `restaurant`, `pickaxe`, `island`, `mount`, `bear`, `horse` or the default `pin`. |
| `shortRange` | Defaults to `true`. Use `false` to keep distant markers on the minimap. |
| `enabled` | Set to `false` to hide a location from both views. |

The client creates markers once at startup and removes its own handles on stop. Invalid and duplicate entries are skipped with a client console message. The directory sends the original entry index back to Lua, so filtering and sorting preserve the configured destination.

## Verify

Run from the resource root with Lua 5.4 and Node.js 20 or later.

```sh
lua5.4 tests/run.lua
node --test tests/nui.test.cjs
```

These tests simulate FiveM natives and browser callbacks, including delayed messages and lost responses. For an in-game check, select a filtered destination as a passenger, then press <kbd>R</kbd> after moving. Check that the same destination is selected and the distance updates. Set the waypoint, reopen the directory and press Esc. Confirm that the waypoint stays in place and that restarting the resource leaves one marker per location.

<p align="center">
  <a href="https://github.com/jonathan0626#fivem-scripts"><picture><source media="(max-width: 720px)" srcset="./docs/images/j-tech/all-mobile.svg"><img width="100%" src="./docs/images/j-tech/all.svg" alt="J-Tech Scripts — All 12 FiveM scripts"></picture></a><br>
  <a href="https://github.com/jonathan0626/jonathan_tp"><picture><source media="(max-width: 720px)" srcset="./docs/images/j-tech/tp-mobile.svg"><img width="33.33%" src="./docs/images/j-tech/tp.svg" alt="Transit Gates — Routes and access"></picture></a><a href="https://github.com/jonathan0626/jonathan_bike"><picture><source media="(max-width: 720px)" srcset="./docs/images/j-tech/bike-mobile.svg"><img width="33.33%" src="./docs/images/j-tech/bike.svg" alt="Portable Bikes — Vehicle durability"></picture></a><a href="https://github.com/jonathan0626/jonathan_object"><picture><source media="(max-width: 720px)" srcset="./docs/images/j-tech/object-mobile.svg"><img width="33.33%" src="./docs/images/j-tech/object.svg" alt="World Objects — Props and prompts"></picture></a>
</p>
