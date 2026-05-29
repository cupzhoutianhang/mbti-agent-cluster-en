# MBTI Multi-Agent Energy Storage Research

A React + Vite application that dispatches MBTI-style expert agents for energy-storage research questions, streams expert reasoning, and synthesizes a chief-engineer answer.

## Features

- Adaptive multi-expert dispatch based on five technical dimensions.
- Optional single-expert mode.
- Deep-thinking mode with provider-returned reasoning content when the model supports it.
- Robust Markdown and KaTeX rendering for formulas, chemistry notation, and tables.
- Conversation history with compact synthesis memory for context continuity.

## Getting Started

```bash
npm install
cp .env.example .env
npm run dev
```

Configure your API key in `.env`:

```env
VITE_API_BASE_URL=https://api.siliconflow.cn/v1
VITE_MODEL=deepseek-ai/DeepSeek-V4-Flash
VITE_DEEPSEEK_API_KEY=your_api_key_here
VITE_CONTEXT_MEMORY_CHARS=42000
```

## Scripts

- `npm run dev`: start the Vite dev server.
- `npm run build`: create a production build.
- `npm run preview`: preview the production build.
- `npm run lint`: run ESLint.

## Repository Hygiene

Do not commit `.env`, `node_modules`, or `dist`. Use `.env.example` as the public configuration template.