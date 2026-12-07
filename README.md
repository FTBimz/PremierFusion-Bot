<div align="center">

  <!-- Ganti URL gambar di bawah ini dengan link direct logo PremierFusion (misalnya link avatar Discord atau file di repo GitHub) -->
  <img src="https://github.com/user-attachments/assets/1c0d11b9-cdde-4d92-9418-b48f674c5c65" alt="PremierFusion Logo" width="140" height="140" />

  <h1>PremierFusion Bot</h1>

  <p>
    A multi-purpose Discord bot built with Node.js, TypeScript, and Discord.js v14 — featuring Groq-powered AI chat with multi-format attachment analysis, moderation tools, server management utilities, information queries, giveaways, web search, and an advanced AFK system.
  </p>

  <!-- Version & Action Badges -->
  <p>
    <img src="https://img.shields.io/badge/Version-v3.6.0-5865F2?style=for-the-badge&logo=github&logoColor=white" alt="Bot Version v3.6.0" />
    <img src="https://img.shields.io/badge/Discord.js-v14-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Discord.js v14" />
    <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  </p>

  <p>
    <!-- Ganti placeholder link (YOUR_BOT_ID, YOUR_INVITE_CODE, YOUR_PAYPAL_USERNAME) dengan link aslimu -->
    <a href="https://top.gg/bot/1523606198241333319/vote" target="_blank">
      <img src="https://img.shields.io/badge/Vote_on-Top.gg-FF3366?style=for-the-badge&logo=discord&logoColor=white" alt="Vote on Top.gg" />
    </a>
    <a href="https://discord.gg/AwYnSzUE9P" target="_blank">
      <img src="https://img.shields.io/badge/Support-Discord_Server-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Join Discord Server" />
    </a>
    <a href="https://www.paypal.com/paypalme/bimamauluta" target="_blank">
      <img src="https://img.shields.io/badge/Donate-PayPal-00457C?style=for-the-badge&logo=paypal&logoColor=white" alt="Support via PayPal" />
    </a>
  </p>

</div>

---

## Features

- **AI Assistant (Groq API):**
  - Interactive `/ask` command and natural `@Mention` / reply conversations with 15-minute session memory and `/reset` support.
  - Multi-format file attachment analysis (up to 8 MB) supporting **Images** (`PNG`, `JPG`, `WEBP`, `GIF` with `eng+ind` OCR), **Documents** (`PDF`, `DOCX`, `TXT`, `RTF`), **Spreadsheets** (`XLSX`, `XLS`, `CSV`, `TSV`), **Presentations** (`PPTX`), and **Audio** transcription (`MP3`).
  - Automatic webpage, YouTube metadata, and GIF link context extraction, plus `/attachment chat enable` and `/attachment chat disable` controls for server administrators.
- **Moderation:** Comprehensive management tools including `/ban`, `/unban`, `/kick`, `/mute`, `/unmute`, `/warn`, `/purge`, and role assignment with color-coded embeds.
- **Utilities:** Announcements, custom messages, support ticketing panels, personal private notes, custom response triggers, and server branding management.
- **Information:** Detailed member info, server statistics, server icons, role metadata, and avatar viewer.
- **Fun and Interaction:** Interactive giveaway management system supporting top winner lists and random selection, dice rolling, and magic 8-ball.
- **Search and Media:** Direct web search, Google Maps location lookup, translation utilities, YouTube video search, and global weather information.
- **AFK System:** Automatic AFK status handler with nickname management, duration tracking, mention alerts, and an unlimited pagination view.

---

## Project Structure

```
PremierFusion-Bot/
├── data/
│   ├── afk.json
│   ├── attachmentSettings.json
│   ├── modlogs.json
│   └── triggers.json
├── src/
│   ├── commands/
│   ├── events/
│   ├── services/
│   │   └── aiService.ts
│   └── utils/
├── temp_uploads/          # Auto-created and cleaned at runtime
├── .env
├── deploy-commands.js
├── index.js
├── package-lock.json
├── package.json
└── tsconfig.json
```

---

## Prerequisites

- Node.js version `18.0.0` or higher (recommended `v20+`)
- npm (Node Package Manager)
- A Discord Bot Token from the [Discord Developer Portal](https://discord.com/developers/applications)
- A Groq API Key from the [Groq Console](https://console.groq.com/)

---

## Installation and Setup

1. Clone the repository or upload the project files to your hosting server:
   ```
   git clone https://github.com/FTBimz/PremierFusion-Bot.git
   cd PremierFusion-Bot
   ```
2. Install dependencies:
   ```
   npm install
   ```
3. Create a `.env` file in the root directory and configure your credentials:
   ```
   TOKEN=your_discord_bot_token_here
   CLIENT_ID=your_client_id_here
   GROQ_API_KEY=your_groq_api_key_here
   ```
4. Deploy slash commands:
   ```
   npx tsx deploy-commands.js
   ```
5. Start the bot:
   ```
   npx tsx index.js
   ```

---

## License

This project is open-source and available under the MIT License.
