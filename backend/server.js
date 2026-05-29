const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const OpenAI = require('openai');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3002;
const MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-ai/DeepSeek-V4-Flash';

const client = new OpenAI({
  apiKey: process.env.DEEPSEEK_API_KEY,
  baseURL: process.env.DEEPSEEK_BASE_URL || 'https://api.siliconflow.cn/v1',
  timeout: 180000
});

app.use(cors({ origin: '*', methods: ['GET', 'POST', 'OPTIONS'] }));
app.use(express.json({ limit: '1mb' }));

const MBTI_AGENTS = [
  { id: 'INTJ', name: 'INTJ-Architect', role: 'Architect', field: 'Materials R&D' },
  { id: 'INTP', name: 'INTP-Theorist', role: 'Theorist', field: 'System Modeling' },
  { id: 'ENTJ', name: 'ENTJ-Manager', role: 'Manager', field: 'System Integration' },
  { id: 'ENTP', name: 'ENTP-Innovator', role: 'Innovator', field: 'Materials R&D' },
  { id: 'ISTJ', name: 'ISTJ-Engineer', role: 'Engineer', field: 'Safety Analysis' },
  { id: 'ISTP', name: 'ISTP-Practitioner', role: 'Practitioner', field: 'Stack Engineering' },
  { id: 'ESTJ', name: 'ESTJ-Supervisor', role: 'Supervisor', field: 'System Integration' },
  { id: 'ESTP', name: 'ESTP-Operator', role: 'Operator', field: 'Stack Engineering' },
  { id: 'INFJ', name: 'INFJ-Strategist', role: 'Strategist', field: 'Materials R&D' },
  { id: 'INFP', name: 'INFP-Idealist', role: 'Idealist', field: 'Safety Analysis' },
  { id: 'ENFJ', name: 'ENFJ-Coordinator', role: 'Coordinator', field: 'System Integration' },
  { id: 'ENFP', name: 'ENFP-Enthusiast', role: 'Enthusiast', field: 'Stack Engineering' },
  { id: 'ISFJ', name: 'ISFJ-Guardian', role: 'Guardian', field: 'Safety Analysis' },
  { id: 'ISFP', name: 'ISFP-Artist', role: 'Artist', field: 'Stack Engineering' },
  { id: 'ESFJ', name: 'ESFJ-Facilitator', role: 'Facilitator', field: 'System Integration' },
  { id: 'ESFP', name: 'ESFP-Supporter', role: 'Supporter', field: 'Stack Engineering' }
];

function requireApiKey() {
  if (!process.env.DEEPSEEK_API_KEY) {
    const error = new Error('Missing DEEPSEEK_API_KEY.');
    error.status = 500;
    throw error;
  }
}

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    agents_count: MBTI_AGENTS.length
  });
});

app.get('/api/agents', (_req, res) => {
  res.json({ agents: MBTI_AGENTS, count: MBTI_AGENTS.length });
});

app.post('/api/analyze', async (req, res, next) => {
  try {
    requireApiKey();
    const problem = String(req.body.problem || '').trim();
    if (!problem) return res.status(400).json({ success: false, error: 'Please provide a problem.' });

    const response = await client.chat.completions.create({
      model: MODEL,
      messages: [
        { role: 'system', content: 'Analyze the energy-storage question and return JSON only with materials, engineering, modeling, safety, integration percentages summing to 100.' },
        { role: 'user', content: problem }
      ],
      temperature: 0.3,
      max_tokens: 800,
      response_format: { type: 'json_object' }
    });

    const content = response.choices?.[0]?.message?.content || '{}';
    res.json({ success: true, analysis: JSON.parse(content), analysis_timestamp: new Date().toISOString() });
  } catch (error) {
    next(error);
  }
});

app.post('/api/integrate', async (req, res, next) => {
  try {
    requireApiKey();
    const problem = String(req.body.problem || 'Energy-storage technical question');
    const expertResponses = Array.isArray(req.body.expert_responses) ? req.body.expert_responses : [];
    if (expertResponses.length === 0) return res.status(400).json({ success: false, error: 'Please provide expert responses.' });

    const response = await client.chat.completions.create({
      model: MODEL,
      messages: [
        { role: 'system', content: 'You are the chief engineer of an energy-storage research team. Integrate expert reports into a structured English technical answer.' },
        { role: 'user', content: `Question:\n${problem}\n\nExpert reports:\n${JSON.stringify(expertResponses, null, 2)}` }
      ],
      temperature: 0.4,
      max_tokens: 3000
    });

    res.json({
      success: true,
      integrated_report: response.choices?.[0]?.message?.content || '',
      integration_timestamp: new Date().toISOString(),
      expert_count: expertResponses.length
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/mbti-recommend', (req, res) => {
  const problemType = String(req.query.problem_type || '').toLowerCase();
  const filtered = problemType
    ? MBTI_AGENTS.filter(agent => agent.field.toLowerCase().includes(problemType) || agent.role.toLowerCase().includes(problemType))
    : MBTI_AGENTS;
  res.json({ recommended_agents: filtered.slice(0, 6), total_agents: MBTI_AGENTS.length });
});

app.use((error, _req, res, _next) => {
  void _next;
  const status = error.status || 500;
  res.status(status).json({ success: false, error: error.message || 'Server error.' });
});

app.listen(PORT, () => {
  console.log(`MBTI Agent API server listening on port ${PORT}`);
});
