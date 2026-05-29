# MBTI Agent API Server

Optional Express backend for the English MBTI multi-agent energy-storage research app.

## Setup

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

Environment variables:

```env
DEEPSEEK_API_KEY=your_api_key_here
DEEPSEEK_BASE_URL=https://api.siliconflow.cn/v1
DEEPSEEK_MODEL=deepseek-ai/DeepSeek-V4-Flash
PORT=3002
```

## Endpoints

- `GET /health`
- `GET /api/agents`
- `POST /api/analyze`
- `POST /api/integrate`
- `GET /api/mbti-recommend`

The frontend can also call the SiliconFlow-compatible API directly, so this backend is optional.