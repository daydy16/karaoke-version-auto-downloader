# Karaoke Track Downloader for Tampermonkey

This Tampermonkey userscript downloads individual MP3 tracks from purchased custom backing tracks on karaoke-version.de.

## Features

- Start a download from a purchased song's mixer and choose which tracks to include.
- Prepare one mix at a time across tabs on the same site and download up to two ready MP3s per tab in parallel.
- See which tracks were saved and retry failed tracks without downloading successful ones again.

## Installation

1. Install Tampermonkey in Chrome and allow it to run userscripts. [Tampermonkey setup](https://www.tampermonkey.net/faq.php?locale=en#Q209)
1. In the Tampermonkey dashboard, create a userscript or open the existing Karaoke Track Downloader.
1. Open the script source, select **Raw**, then copy the code into the Tampermonkey editor and save. [Userscript source](./karaoke-track-downloader.js)
1. In Tampermonkey's **Settings**, switch **Config mode** to **Advanced**. In **Downloads**, set **Download Mode** to **Browser API** and check that `.mp3` is allowed. If Chrome asks for download permission, confirm it and reload the song page. [Tampermonkey download setup](https://www.tampermonkey.net/faq.php?locale=en&q=Q302)

Version 2.2.0 and later check GitHub for updates when **Check for updates** is enabled for the script.
Enable **Automatic installation** in Tampermonkey if you want it to install updates automatically. [Tampermonkey update documentation](https://www.tampermonkey.net/documentation.php?locale=en&q=update_url)

## Usage

1. Sign in to karaoke-version.de and open a custom backing track you have purchased.
1. Below the mixer, open **Spuren und Downloadstatus** if you want to choose specific tracks. All tracks are selected by default.
1. Click **Spuren herunterladen**. Chrome creates `Karaoke-Version Downloads` inside its default download folder and groups the MP3s by artist and song, for example `Karaoke-Version Downloads/all-time-low - umbrella/`.
1. If a track fails, check its status and use **erneut versuchen** to retry it.

## Disclaimer

This script is intended for personal use only.
Please ensure that you comply with the terms and conditions of karaoke-version.de when using this script.
