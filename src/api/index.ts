import { AGENTS, getFrontendIdByMBTI } from '../data/agents';
import { AgentResult, QuestionAnalysis, DimensionWeights, WakeupPathInfo } from '../types/agent';

const API_KEY = (import.meta.env.VITE_DEEPSEEK_API_KEY || import.meta.env.VITE_SILICONFLOW_API_KEY || '') as string;
const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string) || 'https://api.siliconflow.cn/v1';
const MODEL = (import.meta.env.VITE_MODEL as string) || 'deepseek-ai/DeepSeek-V4-Flash';

const FORMULA_OUTPUT_RULES = `DeepSeek V4 Flash output rules:
1. Write explanations, bullets, tables, parameter lists, and headings as normal Markdown text, not inside math.
2. Put only real formulas inside $...$ or $$...$$.
3. Never put prose, Markdown tables, bullets, headings, or parameter lists inside $...$, $$...$$, \\text{}, \\ce{}, \\begin{aligned}, or \\begin{cases}.
4. Chemical formulas should use plain LaTeX math, for example $\\mathrm{LiNi_{0.8}Co_{0.1}Mn_{0.1}O_2}$.
5. Reaction equations should be pure formulas, for example $2\\mathrm{O}^{-} \\rightarrow \\mathrm{O}_2 + 2e^{-}$.
6. Fractions, Greek letters, energies, and angle symbols must be inside math delimiters, for example $\\Delta E=\\frac{|H|^2}{E_1-E_2}$, $\\theta$, $\\delta$.
7. Never output naked LaTeX such as \\frac, \\Delta, E_{vf}, or \\begin{cases}; wrap it in $...$ or $$...$$.
8. Use multi-line math only for true mathematical derivations. Keep English conditions and labels outside the formula block.`;

// ====================================================================
// 16 MBTI x 6-dimensional capability matrix.
// Columns: innovation insight, material design, theoretical modeling,
// logical completeness, domain accuracy, safety analysis.
// ====================================================================
const CAPABILITY_MATRIX: Record<string, number[]> = {
  INTJ: [91.8, 92.5, 89.5, 90.2, 89.8, 88.5],
  INTP: [92.5, 90.8, 94.2, 90.5, 88.5, 87.8],
  ENTJ: [89.2, 91.2, 90.0, 90.5, 89.8, 89.5],
  ENTP: [93.0, 89.5, 92.5, 88.5, 87.0, 86.8],
  ISTJ: [86.5, 89.8, 88.0, 93.5, 94.2, 93.8],
  ESTJ: [85.8, 90.8, 88.2, 92.5, 93.0, 92.5],
  INFJ: [89.5, 86.8, 90.5, 89.0, 88.5, 90.2],
  ENFJ: [88.2, 85.2, 88.2, 88.5, 87.8, 89.5],
  ISTP: [87.0, 87.5, 88.2, 89.5, 89.8, 88.8],
  ENFP: [91.0, 85.5, 89.8, 87.0, 86.2, 87.8],
  ESFJ: [85.0, 86.5, 87.5, 87.8, 88.5, 88.5],
  ISFJ: [85.5, 86.2, 87.0, 88.0, 88.8, 88.8],
  ESTP: [87.5, 87.0, 87.2, 88.5, 89.0, 87.5],
  INFP: [90.5, 85.0, 88.5, 86.5, 85.8, 87.2],
  ISFP: [88.5, 85.0, 86.8, 86.8, 86.5, 87.0],
  ESFP: [87.8, 85.5, 86.5, 86.2, 85.8, 86.8],
};

const DIMENSION_POOLS: Record<string, string[]> = {
  materials:    ['INTJ', 'ENTJ', 'INTP', 'ENTP'],
  engineering:  ['ISTJ', 'ESTJ', 'ENTJ', 'INTJ'],
  modeling:     ['INTP', 'ENTP', 'INTJ', 'INFJ'],
  safety:       ['ISTJ', 'ESTJ', 'INTJ', 'INFJ'],
  integration:  ['ENTJ', 'ISTJ', 'INTJ', 'ESTJ'],
};

function mapToCapabilityWeights(w: number[]): number[] {
  return [
    w[0] * 0.6 + w[2] * 0.4,
    w[0] * 0.8 + w[1] * 0.2,
    w[2] * 0.6 + w[1] * 0.3 + w[4] * 0.1,
    w[3] * 0.5 + w[4] * 0.5,
    w[1] * 0.5 + w[3] * 0.5,
    w[3] * 0.9 + w[0] * 0.1,
  ];
}

const DIMENSION_THRESHOLD = 0.20;
const MAX_AGENTS = 6;

function executeWakeupDecision(
  dimensionWeights: DimensionWeights,
): { agentIds: string[]; wakeupPaths: Record<string, WakeupPathInfo>; reasoning: string } {
  const w = [
    dimensionWeights.materials / 100,
    dimensionWeights.engineering / 100,
    dimensionWeights.modeling / 100,
    dimensionWeights.safety / 100,
    dimensionWeights.integration / 100,
  ];
  const wCapRaw = mapToCapabilityWeights(w);

  // Normalize capability demand so match scores stay in a realistic 85-95 range.
  const wCapSum = wCapRaw.reduce((a, b) => a + b, 0);
  const wCap = wCapRaw.map((v) => v / wCapSum);

  // Compute weighted match scores for every MBTI type.
  const matchScores: { mbti: string; score: number }[] = [];
  for (const [mbti, caps] of Object.entries(CAPABILITY_MATRIX)) {
    let score = 0;
    for (let j = 0; j < 6; j++) score += wCap[j] * caps[j];
    matchScores.push({ mbti, score: Math.round(score * 10) / 10 });
  }
  matchScores.sort((a, b) => b.score - a.score);

  // Fixed threshold: M = 100. After normalization, Path A triggers rarely,
  // while Path B handles most dispatch decisions.
  const MATCH_THRESHOLD = 100;

  console.log('[Wakeup] === Dimension weights ===');
  console.log(`  materials:${dimensionWeights.materials}% engineering:${dimensionWeights.engineering}% modeling:${dimensionWeights.modeling}% safety:${dimensionWeights.safety}% integration:${dimensionWeights.integration}%`);
  console.log(`[Wakeup] Capability demand normalized (sum=${wCapSum.toFixed(3)})`);
  const capLabels = ['innovation', 'materials', 'modeling', 'logic', 'accuracy', 'safety'];
  wCap.forEach((v,i) => console.log(`  ${capLabels[i]}: ${(v*100).toFixed(1)}%`));
  console.log('[Wakeup] === Top-10 match scores ===');
  matchScores.slice(0,10).forEach((m,i) => console.log(`  ${i+1}. ${m.mbti}: ${m.score} ${m.score >= MATCH_THRESHOLD ? 'PathA' : ''}`));
  console.log(`[Wakeup] PathA threshold=${MATCH_THRESHOLD}, PathB threshold=${DIMENSION_THRESHOLD*100}%`);

  const wakeupPaths: Record<string, WakeupPathInfo> = {};
  const activated = new Set<string>();
  const dimNames: Record<string, string> = {
    materials: 'Materials R&D',
    engineering: 'Stack Engineering',
    modeling: 'System Modeling',
    safety: 'Safety Analysis',
    integration: 'System Integration',
  };

  // Path A
  for (const { mbti, score } of matchScores) {
    if (score < MATCH_THRESHOLD) break;
    if (activated.size >= MAX_AGENTS) break;
    const agentId = getFrontendIdByMBTI(mbti);
    if (!agentId) continue;
    activated.add(agentId);
    wakeupPaths[agentId] = { mbti, path: 'A', matchScore: score };
    console.log(`[Wakeup] PathA activate ${mbti} (M=${score})`);
  }

  // Path B
  const dimKeys: (keyof DimensionWeights)[] = ['materials','engineering','modeling','safety','integration'];
  const dimIdxMap: Record<string, number> = {
    materials: 0, engineering: 1, modeling: 2, safety: 3, integration: 4,
  };
  const dimResults: { dimKey: string; weight: number; count: number }[] = [];
  for (const dimKey of dimKeys) {
    const weight = w[dimIdxMap[dimKey]];
    if (weight < DIMENSION_THRESHOLD) {
      console.log(`[Wakeup] PathB skip ${dimKey}: ${(weight * 100).toFixed(0)}% < 20%`);
      continue;
    }
    let count = 0;
    if (weight >= 0.50) count = 3;
    else if (weight >= 0.30) count = 2;
    else count = 1;
    console.log(`[Wakeup] PathB trigger ${dimKey}: ${(weight * 100).toFixed(0)}% -> activate ${count}`);
    dimResults.push({ dimKey, weight, count });
  }
  dimResults.sort((a, b) => b.weight - a.weight);

  for (const { dimKey, count } of dimResults) {
    if (activated.size >= MAX_AGENTS) break;
    const pool = DIMENSION_POOLS[dimKey];
    for (let i = 0; i < Math.min(count, pool.length); i++) {
      if (activated.size >= MAX_AGENTS) break;
      const mbti = pool[i];
      const agentId = getFrontendIdByMBTI(mbti);
      if (!agentId || activated.has(agentId)) {
        if (agentId && activated.has(agentId)) console.log(`[Wakeup] PathB skip ${mbti}: already activated`);
        continue;
      }
      activated.add(agentId);
      const score = matchScores.find((m) => m.mbti === mbti)?.score || 0;
      wakeupPaths[agentId] = { mbti, path: 'B', matchScore: score, triggerDimension: dimNames[dimKey] };
      console.log(`[Wakeup] PathB activate ${mbti} (dimension=${dimKey}, M=${score})`);
    }
  }

  console.log(`[Wakeup] === Result: ${activated.size} agents ===`);

  // Build the dispatch reasoning shown in the UI.
  const agentIds = Array.from(activated);
  const pathACount = agentIds.filter((id) => wakeupPaths[id]?.path === 'A').length;
  const pathBCount = agentIds.filter((id) => wakeupPaths[id]?.path === 'B').length;

  let reasoning = `## Dimension Weight Analysis\n\n`;
  reasoning += `| Dimension | Weight | Threshold Check |\n|:-----|:----:|:--------:|\n`;
  for (const dimKey of dimKeys) {
    const pct = (w[dimIdxMap[dimKey]] * 100).toFixed(0);
    const over = w[dimIdxMap[dimKey]] >= DIMENSION_THRESHOLD;
    reasoning += `| ${dimNames[dimKey]} | **${pct}%** | ${over ? 'Reaches 20%, enters Path B' : 'Below threshold'} |\n`;
  }
  reasoning += `\n## Dual-path Dispatch Decision\n\n`;
  reasoning += `- **Path A (match score >= 100)**: ${pathACount} experts\n`;
  reasoning += `- **Path B (dimension weight >= 20%)**: ${pathBCount} experts\n`;
  reasoning += `- **Total activated this round**: ${agentIds.length} experts (max ${MAX_AGENTS})\n\n`;
  reasoning += `| MBTI | Match Score | Path | Trigger Reason |\n|:-----|:------:|:----:|:--------:|\n`;
  for (const id of agentIds) {
    const info = wakeupPaths[id];
    const trigger = info.path === 'A'
      ? `Match score ${info.matchScore} >= 100`
      : `${info.triggerDimension} reaches 20%`;
    reasoning += `| **${info.mbti}** | ${info.matchScore} | Path ${info.path} | ${trigger} |\n`;
  }

  return { agentIds, wakeupPaths, reasoning };
}

// ====================================================================
// DeepSeek non-streaming request.
// ====================================================================
async function deepseekChat(
  messages: Array<{ role: string; content: string }>,
  signal?: AbortSignal,
  jsonMode = false,
  maxTokens = 2048,
): Promise<{ content: string; reasoning?: string }> {
  const body: Record<string, any> = {
    model: MODEL, messages, temperature: 0.3, max_tokens: maxTokens,
  };
  if (jsonMode) body.response_format = { type: 'json_object' };

  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new Error(`DeepSeek API error ${res.status}: ${await res.text().catch(() => '')}`);
  const data = await res.json();
  const msg = data.choices?.[0]?.message;
  return { content: msg?.content || '', reasoning: msg?.reasoning_content || undefined };
}

// ====================================================================
// DeepSeek streaming request: capture reasoning_content and content.
// ====================================================================
type StreamChunk = { type: 'reasoning'; content: string } | { type: 'answer'; content: string };

function extractReasoningDelta(delta: any): string {
  return delta?.reasoning_content || delta?.reasoning || delta?.thinking_content || delta?.thinking || '';
}

async function* deepseekStreamChat(
  messages: Array<{ role: string; content: string }>,
  signal?: AbortSignal,
  captureReasoning = true,
): AsyncGenerator<StreamChunk> {
  const body: Record<string, any> = {
    model: MODEL,
    messages,
    temperature: 0.35,
    max_tokens: 8192,
    stream: true,
  };
  if (captureReasoning) body.enable_thinking = true;

  let res = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok && captureReasoning && (res.status === 400 || res.status === 422)) {
    const retryBody = { ...body };
    delete retryBody.enable_thinking;
    res = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
      body: JSON.stringify(retryBody),
      signal,
    });
  }
  if (!res.ok) throw new Error(`DeepSeek stream error ${res.status}: ${await res.text().catch(() => '')}`);

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const payload = trimmed.slice(6);
        if (payload === '[DONE]') return;
        try {
          const parsed = JSON.parse(payload);
          const delta = parsed.choices?.[0]?.delta;
          const reasoningDelta = captureReasoning ? extractReasoningDelta(delta) : '';
          if (reasoningDelta) {
            yield { type: 'reasoning', content: reasoningDelta };
          }
          if (delta?.content) {
            yield { type: 'answer', content: delta.content };
          }
        } catch { /* skip */ }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

// ====================================================================
// Public API facade.
// ====================================================================
export const api = {
  /**
   * Analyze the question and dispatch the right experts.
   */
  async analyzeQuestion(question: string, signal?: AbortSignal): Promise<QuestionAnalysis> {
    const systemPrompt = `You are an energy-storage question classifier.
Return only JSON with five integer percentage weights whose sum is 100:
materials, engineering, modeling, safety, integration.
Use clear differences based on the user's core technical focus.`;

    try {
      const content = await deepseekChat([
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Analyze this energy-storage question and return JSON only:\n\n${question}` },
      ], signal, true);

      console.log('[analyzeQuestion] DeepSeek raw:', content.content);
      const jsonMatch = content.content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('No JSON in response');

      const parsed = JSON.parse(jsonMatch[0]);
      const dimensionWeights: DimensionWeights = {
        materials: Number(parsed.materials) || 0,
        engineering: Number(parsed.engineering) || 0,
        modeling: Number(parsed.modeling) || 0,
        safety: Number(parsed.safety) || 0,
        integration: Number(parsed.integration) || 0,
      };

      const total = Object.values(dimensionWeights).reduce((a, b) => a + b, 0);
      if (total > 0 && Math.abs(total - 100) > 2) {
        for (const key of Object.keys(dimensionWeights) as (keyof DimensionWeights)[]) {
          dimensionWeights[key] = Math.round((dimensionWeights[key] / total) * 100);
        }
        const diff = 100 - Object.values(dimensionWeights).reduce((a, b) => a + b, 0);
        if (diff !== 0) dimensionWeights.materials += diff;
      }
      if (total === 0) {
        dimensionWeights.materials = 25; dimensionWeights.engineering = 25;
        dimensionWeights.modeling = 20; dimensionWeights.safety = 15; dimensionWeights.integration = 15;
      }

      console.log('[analyzeQuestion] Normalized weights:', dimensionWeights);

      const { agentIds, wakeupPaths, reasoning } = executeWakeupDecision(dimensionWeights);
      return { recommendedAgents: agentIds, analysis: reasoning, dimensionWeights, wakeupPaths };
    } catch (error: any) {
      if (error?.name === 'AbortError') throw error;
      console.error('[analyzeQuestion] Using fallback dispatch strategy:', error);
      const dw: DimensionWeights = { materials: 30, engineering: 25, modeling: 20, safety: 15, integration: 10 };
      const { agentIds, wakeupPaths, reasoning } = executeWakeupDecision(dw);
      return { recommendedAgents: agentIds, analysis: '[Fallback Mode]\n\n' + reasoning, dimensionWeights: dw, wakeupPaths };
    }
  },

  /**
   * Stream an expert response and capture reasoning plus final answer.
   */
  streamAgentResponse(frontendAgentId: string, question: string, signal?: AbortSignal, deepThinkEnabled = true) {
    const agent = AGENTS.find((a) => a.id === frontendAgentId);
    if (!agent) throw new Error('Agent not found');

    return async function* () {
      const baseResult: AgentResult = {
        agentId: frontendAgentId, agentName: agent.roleChinese,
        mbti: agent.mbti, paradigm: agent.paradigm, content: '', reasoning: '', status: 'thinking',
      };

      const systemPrompt = `You are an expert in energy-storage research.
Role: ${agent.mbti} ${agent.roleChinese}; paradigm: ${agent.paradigm}.
Answer in English. Focus only on your own specialist view and do not claim to be the chief engineer.
${deepThinkEnabled
  ? '[Deep-thinking mode] You may use reasoning_content for necessary physics, chemistry, and engineering derivation. Keep the final answer complete and clear.'
  : '[Direct-answer mode] Do not output or depend on reasoning steps. Produce the structured technical answer directly.'}

${FORMULA_OUTPUT_RULES}`;

      const messages: Array<{ role: string; content: string }> = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `${question}\n\nUse Markdown. Use normal English prose for explanations. Put only formulas inside $...$ or $$...$$. Do not put prose, lists, or tables inside math. Target 600-1200 English words.\n\n${FORMULA_OUTPUT_RULES}` },
      ];

      const maxAttempts = deepThinkEnabled ? 3 : 1;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        let reasoning = '';
        let answer = '';

        try {
          const stream = deepseekStreamChat(messages, signal, deepThinkEnabled);

          for await (const chunk of stream) {
            if (chunk.type === 'reasoning') {
              reasoning += chunk.content;
            } else {
              answer += chunk.content;
            }

            yield {
              ...baseResult,
              reasoning: deepThinkEnabled ? reasoning || undefined : undefined,
              content: answer,
              status: 'thinking' as const,
            };
          }

          const hasFinalAnswer = answer.trim().length > 0;
          const hasFinalReasoning = !deepThinkEnabled || reasoning.trim().length > 0;
          if (!hasFinalAnswer || !hasFinalReasoning) {
            console.warn(`[Reasoning] ${agent.roleChinese}(${agent.mbti}) incomplete deep-thinking stream, retry ${attempt}/${maxAttempts}`);
            if (attempt < maxAttempts) {
              yield { ...baseResult, content: '', reasoning: undefined, status: 'thinking' as const };
              continue;
            }
            yield { ...baseResult, content: '', reasoning: undefined, status: 'error' as const };
            return;
          }

          yield {
            ...baseResult,
            reasoning: deepThinkEnabled ? reasoning || undefined : undefined,
            content: answer,
            status: 'completed' as const,
            summary: extractSummary(answer),
          };
          return;
        } catch (error: any) {
          if (error?.name === 'AbortError') throw error;
          console.error(`Stream response failed (${agent.roleChinese}) attempt ${attempt}/${maxAttempts}:`, error);
          if (attempt < maxAttempts) {
            yield { ...baseResult, content: '', reasoning: undefined, status: 'thinking' as const };
            continue;
          }
          const canComplete = answer.trim() && (!deepThinkEnabled || reasoning.trim());
          yield {
            ...baseResult,
            reasoning: deepThinkEnabled ? reasoning || undefined : undefined,
            content: canComplete ? answer : '',
            status: canComplete ? 'completed' as const : 'error' as const,
            summary: canComplete ? extractSummary(answer) : undefined,
          };
          return;
        }
      }
    };
  },

  /**
   * Integrate expert results into the chief engineer answer.
   */
  async synthesizeResults(results: AgentResult[], question?: string, signal?: AbortSignal, deepThinkEnabled = true): Promise<{ content: string; reasoning?: string }> {
    const completed = results.filter((r) => r.status === 'completed' && r.content);
    if (completed.length === 0) return { content: 'No completed expert analysis is available.' };

    const expertResponses = completed
      .map((r) => `### ${r.agentName} (${r.mbti}, ${r.paradigm})\n${r.content}`)
      .join('\n\n---\n\n');

    const systemPrompt = `You are the chief engineer of an energy-storage research agent cluster.
Answer in English. Integrate the expert reports into a final, structured technical solution.
Resolve conflicts using engineering, physics, and chemistry reasoning. Do not use empty generic wording.

${FORMULA_OUTPUT_RULES}`;

    try {
      const result = await deepseekChat([
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `User question:\n${question || 'Energy-storage technical question'}\n\nThe following are ${completed.length} expert reports:\n\n${expertResponses}\n\nBased on these expert reports, provide the final technical solution directly. Reference concrete expert reasoning where useful.\n\n${FORMULA_OUTPUT_RULES}` },
      ], signal, false, 8192);
      return {
        content: result.content || generateFallbackSynthesis(completed, question),
        reasoning: deepThinkEnabled ? result.reasoning : undefined,
      };
    } catch (error: any) {
      if (error?.name === 'AbortError') throw error;
      console.error('Synthesis failed:', error);
      return { content: generateFallbackSynthesis(completed, question) };
    }
  },
};

function extractSummary(content: string): string {
  return content.split('\n').filter(l => l.trim() && (l.includes('##') || (l.includes('**') && l.length < 100))).slice(0, 4).join('\n');
}

function generateFallbackSynthesis(results: AgentResult[], question?: string): string {
  const expertTexts = results
    .filter(r => r.content)
    .map(r => `### ${r.agentName} (${r.mbti})\n\n${r.content}`)
    .join('\n\n---\n\n');
  if (!expertTexts) return 'No valid expert analysis was produced. Please try again.';
  return `*Note: synthesis API failed, so the following is a direct compilation of expert reports.*\n\n## Expert Report Compilation\n\n> Question: ${question || 'Energy-storage technical question'}\n\n${expertTexts}`;
}
