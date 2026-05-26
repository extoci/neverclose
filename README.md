# neverclose

a tiny chromium extension that asks before closing tabs that have been open for a while.

this exists because some tabs become load-bearing after thirty minutes and the browser does not know that.

## install

download the latest zip from [releases](https://github.com/extoci/neverclose/releases/latest):

unzip it, then open `chrome://extensions`, enable developer mode, click **load unpacked**, and select the unzipped folder.

## what it does

`neverclose` tracks when each tab was opened. after the threshold passes, it arms a small `beforeunload` guard inside normal web pages.

that means it works on regular `http`, `https`, and `file` pages. chromium does not let extensions inject into pages like `chrome://`, the chrome web store, or some internal/pdf views, so those tabs cannot be guarded.

## development

the only important thing here is how to pack it into a zip, which is just:

```sh
npm run zip
```

that writes:

```txt
dist/neverclose.zip
```

do with that as you will. i upload it to gh releases.

## notes

modern browsers are picky about unload prompts. the page needs a real click/key interaction before chromium will show the dialog. this will not affect seriously important tabs, as you've probably already interacted with them considering they matter to you.

chromium exposes the same unload event for closing, reloading, and address-bar navigation, so `neverclose` suppresses the prompt for obvious in-page navigation like clicking links or submitting forms. browser-level navigation can still look like closing from the extension's point of view.

## acknowledgements

uses [geist mono](https://vercel.com/font) for the popup ui.

built by [exotic](https://x.com/ex0t1clol) with codex.
