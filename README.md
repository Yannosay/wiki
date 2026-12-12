# Yannosay Wiki

The source of [wiki.yannosay.com](https://wiki.yannosay.com), the wiki about Yannosay Productions.

The articles are MediaWiki text. MediaWiki renders them when the wiki is built, and a Cloudflare Worker serves the result, including search, typeahead, random pages and the script loader. No PHP runs in production.

## Edit an article

Every page is a file in `content/<Namespace>/<Title>.wiki`. **Edit source** on a page of the wiki opens its file here. Changes appear on the wiki after the next deployment. The [style guide](https://wiki.yannosay.com/wiki/Yannosay_Wiki:Style_guide) explains how articles are written.

Images go into `content/files`, and their descriptions into `content/File`.

## Build and deploy

Requires Node.js 22 or newer and PHP 8.1 or newer with the extensions `curl`, `fileinfo`, `gd`, `intl`, `mbstring` and `pdo_sqlite`. PHP is taken from `.cache/php` if it exists there, otherwise from the path. Pygments adds syntax colours and is optional.

```
npm install
npm run setup
npm run build
npm run check
npm run dev
npm run deploy
```

| Command | What it does |
| --- | --- |
| `setup` | Downloads the pinned MediaWiki release and verifies its checksum |
| `build` | Imports `content` into a fresh wiki and exports it to `dist` |
| `check` | Checks links, sections, files, search and redirects in `dist` |
| `dev` | Serves `dist` locally |
| `deploy` | Builds, checks and publishes the wiki |

Stop `dev` before building, because the build replaces `dist`.

## Layout

| Folder | Content |
| --- | --- |
| `content` | Articles, templates, interface texts and images |
| `mediawiki` | MediaWiki settings |
| `scripts` | Setup, build, export and checks |
| `static` | Files served as they are |
| `worker` | The Cloudflare Worker |

Yannosay Wiki is not an official Minecraft product and is not approved by or associated with Mojang or Microsoft. Names, logos and images belong to their owners.
