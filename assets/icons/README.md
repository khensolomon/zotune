# Icons

The apps' icons come from the zotune mark: an open book whose left page is a
hornbill's head. Black and white only; the mark is white on a black tile.

| File | Size | Used by |
|---|---|---|
| `desktop.png` | 1024 | the desktop apps: a black rounded tile at 84 %, set in as desktop icons are, the mark at 58 % of it |
| `ios.png` | 1024 | iOS: black edge to edge with no transparent pixel (Apple refuses any), the mark at 56 %; iOS cuts its own corners |
| `android-foreground.png` | 1024 | Android's adaptive icon, front layer: the mark at 40 %, inside the circle a launcher may cut |
| `android-background.png` | 432 | its back layer: black |

Each PNG is drawn from the SVG of the same name (`rsvg-convert -w 1024 desktop.svg -o desktop.png`,
or Inkscape); the SVGs hold the mark's path and say where it sits.

Tauri's generator makes every size, `.icns`, `.ico` and the Android icons from
them, as `app-icons.json` describes, into `src-tauri/icons`:

```sh
npm run app:icons
```

iOS takes its icons from `ios.png` instead, so that none has a transparent pixel:

```sh
npx tauri icon assets/icons/ios.png -o src-tauri/icons
```

The Android and iOS projects are generated (`tauri android init`, `tauri ios
init`); the generator copies the icons into them when it runs after that, as CI
does.
