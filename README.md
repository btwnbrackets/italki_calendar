# italki Lesson Calendar Exporter


[![Get for Chrome](https://img.shields.io/chrome-web-store/v/meofdgijlmjbahfocfkkoemaagngcfjp?logo=Google%20Chrome&style=for-the-badge&logoColor=white&color=lightblue&label=get%20for%20chrome)](https://chromewebstore.google.com/detail/italki-lesson-calendar-ex/meofdgijlmjbahfocfkkoemaagngcfjp)

[![Get for Firefox](https://img.shields.io/amo/v/italki-calendar-exporter?logo=Firefox&style=for-the-badge&color=orange&label=get%20for%20firefox)](https://addons.mozilla.org/en-US/firefox/addon/italki-calendar-exporter/)

![video](assets/v2_video.gif)


Capture                    |  Filter                   | Download
:-------------------------:|:-------------------------:|:-------------------------:
![captured, ready to download or filter](assets/v2_ready.png)  |  ![filter](assets/v2_filter.png) | ![download](assets/v2_download.png)


Browser extension that captures past italki lesson data from the italki calendar and exports it as an `.ics` calendar file.


## Features

- Captures lesson data while you browse the italki calendar
- Allows filtering lessons by date, language, or teacher
- Selection and deselection of lessons
- Saves captured lessons locally inside the extension
- Exports captured lessons to an `.ics` file
- Lets you reset saved captures from the popup

## How It Works

1. Open the italki calendar page.
2. Scroll or change date ranges so lessons load.
3. The extension captures the loaded lesson data and stores it locally.
4. Open the popup, filter/select as desired, and choose `Download ICS`.

## Development

Install dependencies:

```bash
npm install
```

Run Chrome dev mode:

```bash
npm run dev
```

Run Firefox dev mode:

```bash
npm run dev:firefox
```

Type-check:

```bash
npm run compile
```

Build production bundles:

```bash
npm run build
npm run build:firefox
```

Create uploadable ZIPs:

```bash
npm run zip
npm run zip:firefox
```

Generate extension icons from the source SVG:

```bash
npm run generate:icons
```

## Permissions

- `storage`: stores captured lesson data locally in the browser
- `downloads`: enables exporting the `.ics` file
- `https://*.italki.com/*`
- `https://api.italki.com/*`

## Privacy

This extension is designed to keep captured lesson data in the user's browser and generate a local calendar export. Check [PRIVACY](./PRIVACY.md) for the policy.

## License

This project is currently set up with an MIT [LICENSE](./LICENSE)
