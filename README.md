# Karaoke Track Downloader for Tampermonkey

This Tampermonkey userscript downloads individual MP3 tracks from purchased custom backing tracks on karaoke-version.de.

## Features

- Start a download from a purchased song's mixer and choose which tracks to include.
- Prepare one mix at a time across tabs on the same site and download up to two ready MP3s per tab in parallel.
- See which tracks were saved and retry failed tracks without downloading successful ones again.

## Installation

1. Install Tampermonkey in Chrome and allow it to run userscripts. [Tampermonkey setup](https://www.tampermonkey.net/faq.php?locale=en#Q209)
1. In the Tampermonkey dashboard, open **Utilities → Import from URL**.
1. Paste the GitHub Raw URL and select **Install**. If you already have a copy, confirm **Overwrite** to replace it with the GitHub version. [Raw userscript URL](https://raw.githubusercontent.com/daydy16/karaoke-version-auto-downloader/refs/heads/main/karaoke-track-downloader.js)
1. In Tampermonkey's **Settings**, switch **Config mode** to **Advanced**. In **Downloads**, set **Download Mode** to **Browser API** and check that `.mp3` is allowed. If Chrome asks for download permission, confirm it and reload the song page. [Tampermonkey download setup](https://www.tampermonkey.net/faq.php?locale=en&q=Q302)

In the script settings, enable **Check for updates** and verify that **Update URL** shows GitHub.
If Tampermonkey marks the script as locally modified or shows `none` as the update URL, import it again from the URL above.
Enable **Automatic installation** in Tampermonkey if you want it to install updates automatically. [Tampermonkey update documentation](https://www.tampermonkey.net/documentation.php?locale=en&q=update_url)

## Usage

1. Sign in to karaoke-version.de and open a custom backing track you have purchased.
1. Below the mixer, open **… tracks and download status** if you want to choose specific tracks. All tracks are selected by default.
1. Click **Download … tracks**. Chrome creates `Karaoke-Version Downloads` inside its default download folder and groups the MP3s by artist and song, for example `Karaoke-Version Downloads/all-time-low - umbrella/`.
1. If the server briefly returns an empty status, the script checks the same mix again. If the service asks for a short wait, the script waits and continues on its own. If the service reports a longer limit or keeps returning an unknown status, the queue pauses. Follow the message and click the download button to continue with the remaining tracks.
1. The tab remembers confirmed transfers for each purchased song and pitch across reloads. A new tab can start a fresh batch. A download made with a version older than 2.3 has no saved record after a reload.

## Support

If this script saves you time, you can [buy me a coffee](https://buymeacoffee.com/daydy). ☕

## Disclaimer

This script is intended for personal use only.
Please ensure that you comply with the terms and conditions of karaoke-version.de when using this script.
