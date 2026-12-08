# Lumen

Lumen is an Android-first AI workspace for chats, projects, and creative work. Use a downloaded model when you're offline, or bring your own API key to connect an online model.

![Lumen promotional artwork inspired by the app’s chat and model screens](docs/showcase/lumen-hero.webp)

## What you can do

- **Chat online or offline.** Connect Groq, OpenRouter, or Google Gemini in **Settings → Bring your own key**. On Android, download a model in **Offline models** and choose **Offline only** to keep chat inference on your phone.
- **Keep work together.** Group chats into projects with shared instructions, search conversations, and jump through long replies with the conversation outline. Editable memory files can give later chats relevant context. Incognito keeps sessions out of local history and skips saved memory.
- **Work with more than text.** Attach photos and documents, preview PDFs, dictate messages, and play replies aloud. Lumen can select a relevant installed skill automatically when your request matches.
- **Create and preview.** Open interactive HTML and Markdown files from a reply. With a Cloudflare Workers AI connection, generate or revise images from chat and find the results alongside their prompts in **Images**.

## Screenshots

<p align="center">
  <img src="docs/showcase/chat.webp" alt="A Lumen chat with a formatted Kyoto itinerary" width="29%">
  <img src="docs/showcase/offline-models.webp" alt="The offline model catalog with downloadable models" width="29%">
  <img src="docs/showcase/connections.webp" alt="The Bring your own key sheet with four provider connections" width="29%">
</p>

Screenshots show the app's web preview with demo content. The Android build also supports on-device inference and native navigation and file handling.

## Run from source

Use Node.js 22.13 or later in the 22.x series, or Node.js 24.3 or later in the 24.x series. Android development also requires Android Studio and the Android SDK.

```sh
npm ci
npm run web
```

For the Android development build, connect an Android device or start an emulator, then run `npm run android`. Open **Settings → Bring your own key** to configure online chat or image generation. Provider usage follows your own account's limits and billing.

```sh
npm run typecheck
node --experimental-strip-types --test tests/*.test.mjs
```

Lumen is in preview. Settings includes a Privacy page, and **About Lumen** links to the privacy policy, terms, and model licenses.
