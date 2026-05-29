import { useState, useRef, useEffect, useCallback } from 'react';
import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import katex from 'katex';
import { api } from '../api';
import { AgentResult, AnalysisResult, WorkflowStep, DimensionWeights } from '../types/agent';
import { AGENTS } from '../data/agents';
import WorkflowTimeline from '../components/WorkflowTimeline';

export interface ConversationHistory {
  id: string;
  question: string;
  entries: AnalysisResult[];
  timestamp: string;
}

interface ChatPageProps {
  selectedHistory: ConversationHistory | null;
  activeHistoryId: string | null;
  onHistoryUpdate: (item: ConversationHistory) => void;
  onNewConversation: () => void;
  onSetActiveHistoryId: (id: string) => void;
}

// ===== Text cleanup pipeline =====
function stripCodeWrapper(text: string): string {
  const trimmed = text.trim();
  const fullWrap = /^```(?:json|markdown|md)?\s*\n?([\s\S]*?)\n?```\s*$/i;
  const match = trimmed.match(fullWrap);
  if (match) return match[1];
  const partialOpen = /^```(?:json|markdown|md)?\s*\n/i;
  if (partialOpen.test(trimmed)) {
    return trimmed.replace(partialOpen, '').replace(/\n```\s*$/i, '');
  }
  return text;
}

function unwrapMathCode(text: string): string {
  return text
    .replace(/^```(?:latex|tex|markdown|md)?\s*$/gim, '')
    .replace(/^```\s*$/gim, '')
    .replace(/^( {4}|\t)(?=.*(?:\$|\\[a-zA-Z]))/gm, '')
    .replace(/`([^`\n]*(?:\$|\\[a-zA-Z]+)[^`\n]*)`/g, '$1');
}

// Normalize common model-produced LaTeX so KaTeX can render it reliably.
function fixLatexDelimiters(text: string): string {
  return text
    .replace(/\\\$/g, '$')
    .replace(/\/\$\$(?=\\(?:mathrm|text|ce)\{)/g, '/')
    .replace(/\$([^$\n]*?)\/\$\$([^$\n]*?)\$/g, (_, left, right) => `$${left}/${right}$`)
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, body) => `$$${body}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, body) => `$${body}$`);
}

function stripThinkTags(text: string): string {
  return text.replace(/<\/?think>/gi, '');
}

function fixNestedInlineMath(text: string): string {
  return text
    .replace(/\$\\mathrm\{([^{}]+)\}\s*\(\s*\$([^$]+)\$\s*\)/g, (_, formula, orbital) => (
      `$\\mathrm{${formula}}(${orbital})$`
    ))
    .replace(/\$\\mathrm\{([^{}]+)\}\s*\[\s*\$([^$]+)\$\s*\]/g, (_, formula, orbital) => (
      `$\\mathrm{${formula}}[${orbital}]$`
    ));
}

function normalizeDisplayMathBlocks(text: string): string {
  return text.replace(/\$\$([\s\S]*?)\$\$/g, (_, body) => `\n\n$$\n${body.trim()}\n$$\n\n`);
}

function normalizeLatexCommands(text: string): string {
  return text
    .replace(/(?<!\\)(theta|delta|sigma|psi|phi|Delta|Theta|Sigma|Psi|Phi)(?=\b)/g, '\\$1');
}

function canRenderLatex(expr: string, displayMode = false): boolean {
  try {
    katex.renderToString(expr, { displayMode, throwOnError: true, strict: false });
    return true;
  } catch {
    return false;
  }
}

function repairPlainFormula(expr: string): string {
  let repaired = expr.trim()
    .replace(/\bDelta\b/g, '\\Delta')
    .replace(/\btheta\b/g, '\\theta')
    .replace(/\bdelta\b/g, '\\delta')
    .replace(/\bsigma\b/g, '\\sigma')
    .replace(/\bpsi\b/g, '\\psi')
    .replace(/\bphi\b/g, '\\phi')
    .replace(/\bfrac\b/g, '\\frac')
    .replace(/\bsqrt\b/g, '\\sqrt');

  repaired = repaired.replace(
    /\\frac\s*\|([^|]+)\|\^?2\s*([A-Za-z]_\{?[^=\n]+?\)?)(?:\s*-\s*([A-Za-z]_\{?[^=\n]+?\)?))?$/g,
    (_, numerator, d1, d2) => `\\frac{|${numerator}|^2}{${d2 ? `${d1} - ${d2}` : d1}}`,
  );

  repaired = repaired
    .replace(/\b([A-Za-z])_([A-Za-z][A-Za-z0-9-]*\([^()\n]+\))/g, '$1_{\\mathrm{$2}}')
    .replace(/\b([A-Za-z])_([A-Za-z][A-Za-z0-9-]*)\b/g, '$1_{\\mathrm{$2}}')
    .replace(/\b([A-Za-z])_\{([A-Za-z][A-Za-z0-9-]*\([^{}\n]+\))\}/g, '$1_{\\mathrm{$2}}')
    .replace(/\b([A-Za-z])_\{([A-Za-z][A-Za-z0-9-]*)\}/g, '$1_{\\mathrm{$2}}')
    .replace(/\\mathrm\{([^{}]*-[^{}]*)\}/g, (_, label) => `\\text{${escapeTextCommandBody(label)}}`);

  return repaired;
}

function finalizeLatexExpression(expr: string, displayMode = false): string | null {
  const candidates = [
    sanitizeLatexExpression(expr),
    repairPlainFormula(sanitizeLatexExpression(expr)),
    repairPlainFormula(expr),
  ];
  return candidates.find((candidate) => canRenderLatex(candidate, displayMode)) || null;
}

function escapeLatexText(text: string): string {
  return text
    .replace(/\\/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/([#$%&_])/g, '\\$1')
    .replace(/\^/g, '\\^{}')
    .replace(/~/g, '\\~{}')
    .replace(/\s+/g, ' ')
    .trim();
}

function forceSafeLatex(expr: string, displayMode = false): string {
  const normalized = sanitizeLatexExpression(repairPlainFormula(expr));
  if (canRenderLatex(normalized, displayMode)) return normalized;

  const lines = expr
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const safeLines = (lines.length ? lines : [expr]).map((line) => {
    const repaired = sanitizeLatexExpression(repairPlainFormula(line));
    if (canRenderLatex(repaired, false)) return repaired;
    return `\\text{${escapeLatexText(line) || 'formula format error'}}`;
  });

  if (safeLines.length === 1) return safeLines[0];
  return `\\begin{aligned}${safeLines.map((line) => `&${line}`).join('\\\\')}\\end{aligned}`;
}

function sanitizeLatexExpression(expr: string): string {
  return expr
    .trim()
    .replace(/\\\s*(?=\n|$)/g, '\\\\')
    .replace(/\(([^()]*[\u4e00-\u9fa5][^()]*)\)/g, (_, label) => `\\text{${label}}`)
    .replace(/\\text\{\\text\{([^{}]*)\}\}/g, (_, body) => `\\text{${body}}`)
    .replace(/\\text\{([^{}]*(?:\\[a-zA-Z]+|[_^])[^{}]*)\}/g, (_, body) => `\\mathrm{${body}}`)
    .replace(/\\mathrm\{([A-Z][a-z]?)\(([^{}]*(?:\{[^{}]*\}[^{}]*)*)\)\}/g, '\\mathrm{$1}($2)')
    .replace(/\\text\{([^{}]*)\}/g, (_, body) => `\\text{${escapeTextCommandBody(body)}}`);
}

function isLatexFormulaLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || /@@MATH_\d+@@/.test(trimmed)) return false;
  if (/\\(?:begin|end)\{[a-zA-Z*]+\}/.test(trimmed)) return true;
  const commands = trimmed.match(/\\[a-zA-Z]+/g) || [];
  const structure = trimmed.match(/[_^{}&]|\\\\|[=<>]/g) || [];
  const hasMathSubject = /(?:[A-Za-z]\\?\(|[A-Za-z]_\{?|[A-Za-z]\^|\\(?:frac|sqrt|Delta|theta|delta|sigma|psi|phi|mathrm|text|exp|ln|leq|geq|approx|rightarrow))/.test(trimmed);
  return commands.length > 0 && hasMathSubject && structure.length >= 2;
}

function finalizeFormulaBlock(block: string): string {
  const sanitized = finalizeLatexExpression(block, true);
  return `$$\n${sanitized || forceSafeLatex(block, true)}\n$$`;
}

function normalizeMathRuns(text: string): string {
  const protect: string[] = [];
  let out = text.replace(/\$\$([\s\S]*?)\$\$|\$([^$\n]+)\$/g, (match, displayBody, inlineBody) => {
    const displayMode = displayBody !== undefined;
    const body = displayMode ? displayBody : inlineBody;
    const sanitized = finalizeLatexExpression(body, displayMode);
    const formula = sanitized || forceSafeLatex(body, displayMode);
    const replacement = displayMode ? `\n\n$$\n${formula}\n$$\n\n` : `$${formula}$`;
    protect.push(replacement);
    return `@@MATH_${protect.length - 1}@@`;
  });

  out = out.replace(/(^|\n)([^\n]*\\begin\{([a-zA-Z*]+)\}[\s\S]*?\\end\{\3\})/g, (match, prefix, block) => {
    const replacement = finalizeFormulaBlock(block);
    protect.push(replacement);
    return `${prefix}@@MATH_${protect.length - 1}@@`;
  });

  const normalizedLines: string[] = [];
  let formulaBuffer: string[] = [];
  const flushFormulaBuffer = () => {
    if (formulaBuffer.length === 0) return;
    normalizedLines.push(finalizeFormulaBlock(formulaBuffer.join('\n')));
    formulaBuffer = [];
  };

  for (const line of out.split('\n')) {
    if (isLatexFormulaLine(line)) {
      formulaBuffer.push(line.trim());
      continue;
    }
    flushFormulaBuffer();
    normalizedLines.push(line);
  }
  flushFormulaBuffer();
  out = normalizedLines.join('\n');

  return out.replace(/@@MATH_(\d+)@@/g, (_, idx) => protect[Number(idx)] || '');
}

function escapeTextCommandBody(body: string): string {
  return body.replace(/_/g, '\\_');
}

function normalizeMaterialLatex(text: string): string {
  let normalized = text
    .replace(/\\mathrm\{([A-Z][a-z]?)\(([^{}]*(?:\{[^{}]*\}[^{}]*)*)\)\}/g, '\\mathrm{$1}($2)')
    .replace(/\\mathrm\{([^{}]*-[^{}]*)\}/g, (_, label) => `\\text{${label}}`)
    .replace(/\\text\{([^{}]*)\}/g, (_, label) => `\\text{${escapeTextCommandBody(label)}}`);

  return normalized;
}

function isInsideDollarMath(text: string, index: number): boolean {
  let inlineMath = false;
  let displayMath = false;
  for (let i = 0; i < index; i++) {
    if (text[i] !== '$' || text[i - 1] === '\\') continue;
    if (text[i + 1] === '$') {
      displayMath = !displayMath;
      i++;
    } else {
      inlineMath = !inlineMath;
    }
  }
  return inlineMath || displayMath;
}

function fixUnsupportedLatex(text: string): string {
  const withoutMhchem = text.replace(/\\ce\s*\{([^{}]+)\}/g, (_, formula) => `\\mathrm{${formula}}`);
  return withoutMhchem.replace(/\\mathrm\s*\{([^{}]+)\}/g, (match, _formula, offset) => (
    isInsideDollarMath(withoutMhchem, offset) ? match : `$${match}$`
  ));
}

function cleanReasoning(text: string): string {
  if (!text) return text;
  const paragraphs = text.split('\n');
  const cleaned = paragraphs.filter(p => {
    const lower = p.toLowerCase();
    if (lower.includes('word count') || lower.includes('markdown') ||
        lower.includes('math formula') || lower.includes('delimiter') ||
        lower.includes('first person') || lower.includes('we are asked') ||
        lower.includes('role setting') || lower.includes('format requirement') ||
        lower.includes('system prompt')) {
      return false;
    }
    return true;
  });
  return cleaned.join('\n').trim() || ' ';
}

function cleanContent(text: string): string {
  if (!text) return '';
  return normalizeDisplayMathBlocks(
    fixUnsupportedLatex(
      normalizeMathRuns(
        normalizeLatexCommands(
          normalizeMaterialLatex(
            fixNestedInlineMath(
              fixLatexDelimiters(
                unwrapMathCode(stripThinkTags(stripCodeWrapper(text)))
              )
            )
          )
        )
      )
    )
  );
}

function getProgressLabel(pct: number): string {
  if (pct <= 0) return 'Retrieving knowledge';
  if (pct < 30) return 'Retrieving knowledge';
  if (pct < 60) return 'Initial analysis';
  if (pct < 90) return 'Deep reasoning';
  if (pct < 100) return 'Organizing answer';
  return 'Analysis complete';
}

function hasAgentAnswer(agent: AgentResult): boolean {
  return Boolean(agent.content && agent.content.trim());
}

function hasDisplayableAgentAnswer(agent: AgentResult, deepThinkEnabled: boolean): boolean {
  if (!hasAgentAnswer(agent)) return false;
  return !deepThinkEnabled || Boolean(agent.reasoning && agent.reasoning.trim());
}

function hasAgentVisibleOutput(agent: AgentResult, deepThinkEnabled: boolean): boolean {
  if (!deepThinkEnabled) return hasAgentAnswer(agent);
  return Boolean(
    (agent.content && agent.content.trim()) ||
    (agent.reasoning && agent.reasoning.trim())
  );
}

function getAgentDisplayReasoning(agent: AgentResult, deepThinkEnabled: boolean): string {
  if (!deepThinkEnabled) return '';
  return agent.reasoning?.trim() || '';
}

const DEFAULT_CONTEXT_MEMORY_CHARS = 42000;
const MIN_PARTIAL_CONTEXT_CHARS = 600;

function compactSynthesisForContext(text: string): string {
  return stripThinkTags(stripCodeWrapper(text))
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function clipContextText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 12)).trim()}...`;
}

function getContextMemoryCharLimit(): number {
  const fromEnv = Number(import.meta.env.VITE_CONTEXT_MEMORY_CHARS);
  return Number.isFinite(fromEnv) && fromEnv > 2000 ? fromEnv : DEFAULT_CONTEXT_MEMORY_CHARS;
}

const DIM_LABELS: Record<keyof DimensionWeights, string> = {
  materials: 'Materials R&D',
  engineering: 'Stack Engineering',
  modeling: 'System Modeling',
  safety: 'Safety Analysis',
  integration: 'System Integration',
};

const DIM_KEYS: (keyof DimensionWeights)[] = ['materials', 'engineering', 'modeling', 'safety', 'integration'];

function normalizeWakeupDimensionName(value?: string): string {
  if (!value) return 'Related Dimension';
  const exactMap: Record<string, string> = {
    materials: 'Materials R&D',
    engineering: 'Stack Engineering',
    modeling: 'System Modeling',
    safety: 'Safety Analysis',
    integration: 'System Integration',
    '\u93c9\u612d\u67a1\u942e\u65bf\u5f42': 'Materials R&D',
    '\u9422\u975b\u7222\u5bb8\u30e7\u25bc': 'Stack Engineering',
    '\u7eef\u8364\u7cba\u5be4\u70d8\u0101': 'System Modeling',
    '\u7039\u590a\u53cf\u9352\u55d8\u703d': 'Safety Analysis',
    '\u7eef\u8364\u7cba\u95c6\u55d8\u579a': 'System Integration',
  };
  const trimmed = value.trim();
  if (exactMap[trimmed]) return exactMap[trimmed];
  const fuzzy = Object.entries(exactMap).find(([bad]) => trimmed.includes(bad));
  return fuzzy ? fuzzy[1] : trimmed;
}

function buildDispatchReasoning(
  dimensionWeights: DimensionWeights,
  wakeupPaths: NonNullable<AnalysisResult['wakeupPaths']>,
): string {
  const agents = Object.values(wakeupPaths);
  const pathACount = agents.filter((info) => info.path === 'A').length;
  const pathBCount = agents.filter((info) => info.path === 'B').length;

  let text = '## Dimension Weight Analysis\n\n';
  text += '| Dimension | Weight | Threshold Check |\n|:-----|:----:|:--------:|\n';
  for (const key of DIM_KEYS) {
    const pct = dimensionWeights[key] ?? 0;
    text += `| ${DIM_LABELS[key]} | **${pct}%** | ${pct >= 20 ? 'Reaches 20%, enters Path B' : 'Below threshold'} |\n`;
  }

  text += '\n## Dual-path Dispatch Decision\n\n';
  text += `- **Path A (match score >= 100)**: ${pathACount} experts\n`;
  text += `- **Path B (dimension weight >= 20%)**: ${pathBCount} experts\n`;
  text += `- **Total activated this round**: ${agents.length} experts (max 6)\n\n`;
  text += '| MBTI | Match Score | Path | Trigger Reason |\n|:-----|:------:|:----:|:--------:|\n';

  for (const info of agents) {
    const trigger = info.path === 'A'
      ? `Match score ${info.matchScore} >= 100`
      : `${normalizeWakeupDimensionName(info.triggerDimension)} reaches 20%`;
    text += `| **${info.mbti}** | ${info.matchScore} | Path ${info.path} | ${trigger} |\n`;
  }

  return text;
}

const mdPlugins = {
  remarkPlugins: [remarkGfm, [remarkMath, { singleDollarTextMath: true }]],
};

function renderKatexHtml(formula: string, displayMode = false): string | null {
  try {
    return katex.renderToString(formula, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return null;
  }
}

function InlineMathFallback({ text }: { text: string }) {
  const parts: Array<{ type: 'text' | 'math'; value: string }> = [];
  const pattern = /\$([^$\n]+)\$/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text))) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    parts.push({ type: 'math', value: match[1] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) parts.push({ type: 'text', value: text.slice(lastIndex) });

  return (
    <>
      {parts.map((part, idx) => {
        if (part.type === 'text') return <span key={idx}>{part.value}</span>;
        return <MathRenderer key={idx} formula={part.value} />;
      })}
    </>
  );
}

function MathRenderer({ formula, displayMode = false }: { formula: string; displayMode?: boolean }) {
  const fixed = finalizeLatexExpression(formula, displayMode) || forceSafeLatex(formula, displayMode);
  const html = renderKatexHtml(fixed, displayMode) || renderKatexHtml(forceSafeLatex(formula, displayMode), displayMode);
  if (html) {
    return displayMode
      ? <div className="math-display-safe" dangerouslySetInnerHTML={{ __html: html }} />
      : <span className="math-inline-safe" dangerouslySetInnerHTML={{ __html: html }} />;
  }
  return <span className="math-inline-safe" dangerouslySetInnerHTML={{ __html: katex.renderToString('\\text{formula format error}', { throwOnError: false }) }} />;
}

function childrenToText(children: any): string {
  if (children === null || children === undefined) return '';
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(childrenToText).join('');
  if (children.props?.children) return childrenToText(children.props.children);
  return '';
}

const mdComponents = {
  pre({ children }: any) {
    const raw = childrenToText(children);
    if (/\\[a-zA-Z]+|[_^{}=&]/.test(raw)) {
      return <MathRenderer formula={raw} displayMode />;
    }
    return <pre>{children}</pre>;
  },
  code({ className, children, ...props }: any) {
    const raw = String(children).replace(/\n$/, '');
    const isMath = String(className || '').includes('language-math') || String(className || '').includes('math-');
    if (isMath) {
      return <MathRenderer formula={raw} displayMode={String(className || '').includes('math-display')} />;
    }
    if (!className && /(?:\$[^$\n]+\$|\\[a-zA-Z]+)/.test(raw)) {
      return <InlineMathFallback text={cleanContent(raw)} />;
    }
    return <code className={className} {...props}>{children}</code>;
  },
  span({ className, children, ...props }: any) {
    if (String(className || '').includes('katex-error')) {
      const raw = childrenToText(children);
      const formula = finalizeLatexExpression(raw) || finalizeLatexExpression(raw, true);
      const html = formula ? renderKatexHtml(formula, false) || renderKatexHtml(formula, true) : null;
      return html
        ? <span {...props} dangerouslySetInnerHTML={{ __html: html }} />
        : <span {...props}>{raw}</span>;
    }
    return <span className={className} {...props}>{children}</span>;
  },
};

const markdownProps = { ...mdPlugins, components: mdComponents };

interface ChatInputPanelProps {
  isProcessing: boolean;
  mode: 'collaborative' | 'single';
  selectedMbti: string;
  deepThinkEnabled: boolean;
  showMbtiDropdown: boolean;
  onModeChange: (mode: 'collaborative' | 'single') => void;
  onSelectedMbtiChange: (id: string) => void;
  onDeepThinkToggle: () => void;
  onMbtiDropdownToggle: () => void;
  onMbtiDropdownClose: () => void;
  onSend: (question: string) => void;
  onStop: () => void;
}

const ChatInputPanel = memo(function ChatInputPanel({
  isProcessing,
  mode,
  selectedMbti,
  deepThinkEnabled,
  showMbtiDropdown,
  onModeChange,
  onSelectedMbtiChange,
  onDeepThinkToggle,
  onMbtiDropdownToggle,
  onMbtiDropdownClose,
  onSend,
  onStop,
}: ChatInputPanelProps) {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  }, [draft]);

  const submit = useCallback(() => {
    const question = draft.trim();
    if (!question || isProcessing) return;
    setDraft('');
    onSend(question);
  }, [draft, isProcessing, onSend]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }, [submit]);

  return (
    <div className="input-area">
      <div className="mode-switcher">
        <button className={`mode-tab ${mode === 'collaborative' ? 'active' : ''}`} onClick={() => onModeChange('collaborative')} disabled={isProcessing}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
          <span>Adaptive Team</span>
        </button>
        <button className={`mode-tab ${mode === 'single' ? 'active' : ''}`} onClick={() => onModeChange('single')} disabled={isProcessing}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          <span>Single Expert</span>
        </button>
        {mode === 'single' && (
          <div className="mbti-select-wrapper">
            <button className="mbti-select-btn" onClick={onMbtiDropdownToggle} disabled={isProcessing}>
              <span>{AGENTS.find((a) => a.id === selectedMbti)?.mbti}</span>
              <svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M1 1l4 4 4-4"/></svg>
            </button>
            {showMbtiDropdown && (
              <div className="mbti-dropdown">
                {AGENTS.map((a) => (
                  <button key={a.id} className={`mbti-dropdown-item ${selectedMbti === a.id ? 'selected' : ''}`}
                    onClick={() => { onSelectedMbtiChange(a.id); onMbtiDropdownClose(); }}>
                    <strong>{a.mbti}</strong> {a.roleChinese}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="input-wrapper">
        <textarea ref={inputRef} className="chat-input"
          placeholder="Ask an energy-storage research question..."
          value={draft} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown} rows={1} disabled={isProcessing} />

        <div className="input-actions-row">
          <button className={`input-pill deepthink ${deepThinkEnabled ? 'enabled' : ''}`}
            onClick={onDeepThinkToggle}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v4"/><path d="M12 18v4"/><path d="M4.93 4.93l2.83 2.83"/><path d="M16.24 16.24l2.83 2.83"/><path d="M2 12h4"/><path d="M18 12h4"/><path d="M4.93 19.07l2.83-2.83"/><path d="M16.24 7.76l2.83-2.83"/></svg>
            <span>Deep Think</span>
          </button>
          <div className="input-actions-right">
            {isProcessing ? (
              <button className="stop-btn" onClick={onStop}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><rect x="2" y="2" width="10" height="10" rx="1.5" /></svg>
                <span>Stop</span>
              </button>
            ) : (
              <button className="send-btn" onClick={submit} disabled={!draft.trim()} title="Send">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="12" y1="19" x2="12" y2="5" /><polyline points="5 12 12 5 19 12" /></svg>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});

export default function ChatPage({
  selectedHistory, activeHistoryId, onHistoryUpdate, onNewConversation, onSetActiveHistoryId,
}: ChatPageProps) {

  // Keep activeHistoryId synchronized inside async callbacks.
  const activeIdRef = useRef(activeHistoryId);
  useEffect(() => { activeIdRef.current = activeHistoryId; }, [activeHistoryId]);
  const [workflowStep, setWorkflowStep] = useState<WorkflowStep>('idle');
  const [conversationEntries, setConversationEntries] = useState<AnalysisResult[]>([]);
  const [activeEntryIdx, setActiveEntryIdx] = useState(-1);
  const [showDetailPanel, setShowDetailPanel] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<AgentResult | null>(null);
  const [agentProgress, setAgentProgress] = useState<Record<string, number>>({});

  const [mode, setMode] = useState<'collaborative' | 'single'>('collaborative');
  const [selectedMbti, setSelectedMbti] = useState(AGENTS[0]?.id || '');
  const [deepThinkEnabled, setDeepThinkEnabled] = useState(true);
  const [showMbtiDropdown, setShowMbtiDropdown] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesAreaRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const userScrolledUpRef = useRef(false);
  const streamFlushTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pendingAgentUpdatesRef = useRef<Record<string, AgentResult>>({});
  const lastProgressRef = useRef<Record<string, number>>({});

  // Prevent internal updates from being overwritten by external history changes.
  const internalUpdateRef = useRef(false);
  // Live entry snapshot for history updates.
  const entriesRef = useRef(conversationEntries);
  useEffect(() => { entriesRef.current = conversationEntries; }, [conversationEntries]);

  // Load selected history, skipping internal conversation updates.
  useEffect(() => {
    if (internalUpdateRef.current) {
      internalUpdateRef.current = false;
      return;
    }
    if (selectedHistory) {
      // Backward compatibility for older history records.
      const loaded = (selectedHistory as any).entries
        || ((selectedHistory as any).analysis ? [(selectedHistory as any).analysis] : []);
      setConversationEntries(loaded);
      setActiveEntryIdx(0);
      setWorkflowStep('completed');
    } else {
      setConversationEntries([]);
      setActiveEntryIdx(-1);
      setWorkflowStep('idle');
    }
  }, [activeHistoryId, selectedHistory]);

  // Smart scrolling
  const isNearBottom = useCallback(() => {
    const el = messagesAreaRef.current;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }, []);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const el = messagesAreaRef.current;
    if (!el) return;
    const handler = () => { userScrolledUpRef.current = !isNearBottom(); };
    el.addEventListener('scroll', handler, { passive: true });
    return () => el.removeEventListener('scroll', handler);
  }, [isNearBottom]);

  useEffect(() => {
    if (!userScrolledUpRef.current) scrollToBottom();
  }, [conversationEntries, workflowStep, scrollToBottom]);

  // Update a single entry.
  const updateEntry = useCallback((idx: number, updater: (e: AnalysisResult) => AnalysisResult) => {
    setConversationEntries((prev) => prev.map((e, i) => i === idx ? updater(e) : e));
  }, []);

  const flushAgentUpdate = useCallback((idx: number, agentId: string) => {
    const pending = pendingAgentUpdatesRef.current[agentId];
    if (!pending) return;

    delete pendingAgentUpdatesRef.current[agentId];
    const timer = streamFlushTimersRef.current[agentId];
    if (timer) {
      clearTimeout(timer);
      delete streamFlushTimersRef.current[agentId];
    }

    updateEntry(idx, (e) => ({
      ...e,
      agents: e.agents.map((a) => a.agentId === agentId ? { ...pending } : a),
    }));
  }, [updateEntry]);

  const scheduleAgentUpdate = useCallback((idx: number, agentId: string, result: AgentResult, immediate = false) => {
    pendingAgentUpdatesRef.current[agentId] = result;
    if (immediate) {
      flushAgentUpdate(idx, agentId);
      return;
    }
    if (streamFlushTimersRef.current[agentId]) return;
    streamFlushTimersRef.current[agentId] = setTimeout(() => flushAgentUpdate(idx, agentId), 100);
  }, [flushAgentUpdate]);

  const setAgentProgressSmooth = useCallback((agentId: string, pct: number, force = false) => {
    const normalized = Math.max(0, Math.min(100, pct));
    const previous = lastProgressRef.current[agentId] ?? -1;
    if (!force && normalized < 100 && Math.abs(normalized - previous) < 3) return;

    lastProgressRef.current[agentId] = normalized;
    setAgentProgress((p) => p[agentId] === normalized ? p : { ...p, [agentId]: normalized });
  }, []);

  const clearAgentProgress = useCallback((agentId: string) => {
    delete lastProgressRef.current[agentId];
    setAgentProgress((p) => {
      if (!(agentId in p)) return p;
      const next = { ...p };
      delete next[agentId];
      return next;
    });
  }, []);

  const completeOrRemoveAgent = useCallback((idx: number, agentId: string) => {
    updateEntry(idx, (e) => ({
      ...e,
      agents: e.agents.flatMap((a) => {
        if (a.agentId !== agentId) return [a];
        return hasDisplayableAgentAnswer(a, deepThinkEnabled) ? [{ ...a, status: 'completed' as const }] : [];
      }),
    }));
  }, [deepThinkEnabled, updateEntry]);

  useEffect(() => () => {
    Object.values(streamFlushTimersRef.current).forEach(clearTimeout);
    streamFlushTimersRef.current = {};
    pendingAgentUpdatesRef.current = {};
  }, []);

  const buildContextStr = useCallback((entries: AnalysisResult[] = entriesRef.current): string => {
    const synthesisEntries = entries
      .map((entry, idx) => ({ entry, idx }))
      .filter(({ entry }) => Boolean(entry.synthesis && entry.synthesis.trim()));

    if (synthesisEntries.length === 0) return '';

    const limit = getContextMemoryCharLimit();
    let usedChars = 0;
    const partsNewestFirst: string[] = [];

    for (let i = synthesisEntries.length - 1; i >= 0; i--) {
      const { entry, idx } = synthesisEntries[i];
      const compact = compactSynthesisForContext(entry.synthesis || '');
      if (!compact) continue;

      const header = `[Round ${idx + 1} Integrated Assessment]\nQuestion: ${entry.question}\nConclusion: `;
      const fullPart = `${header}${compact}`;
      const separatorCost = partsNewestFirst.length > 0 ? 2 : 0;
      const remaining = limit - usedChars - separatorCost;
      if (remaining <= 0) break;

      if (fullPart.length <= remaining) {
        partsNewestFirst.push(fullPart);
        usedChars += fullPart.length + separatorCost;
        continue;
      }

      const bodyBudget = remaining - header.length;
      if (bodyBudget >= MIN_PARTIAL_CONTEXT_CHARS) {
        partsNewestFirst.push(`${header}${clipContextText(compact, bodyBudget)}`);
      }
      break;
    }

    const parts = partsNewestFirst.reverse();
    if (parts.length === 0) return '';
    const omittedCount = synthesisEntries.length - parts.length;
    const omittedNote = omittedCount > 0
      ? `\nThe earliest ${omittedCount} integrated assessments were omitted because of the context budget. The retained items are the latest entries that fit.`
      : '';
    return `[Historical Integrated Assessment Memory]\nThe following context comes only from prior synthesis/integrated-answer sections. It excludes raw expert reports and reasoning chains, and keeps as much as possible within the model context budget.${omittedNote}\n\n${parts.join('\n\n')}`;
  }, []);

  const buildFullQuestion = useCallback((question: string): string => {
    const ctx = buildContextStr(entriesRef.current);
    if (!ctx) return question;
    return `${ctx}\n\n[Current Question] ${question}\n\nContinue the answer using the historical integrated assessment memory when relevant. Do not restate the full history; cite only the key conclusions needed for the current question.`;
  }, [buildContextStr]);

  // ===== Send =====
  const handleSend = useCallback(async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || (workflowStep !== 'idle' && workflowStep !== 'completed')) return;

    abortControllerRef.current?.abort();
    const ac = new AbortController();
    abortControllerRef.current = ac;
    userScrolledUpRef.current = false;
    internalUpdateRef.current = true;

    // Prefer the active conversation id; create a new one only for new chats.
    const currentConversationId = activeIdRef.current || Date.now().toString();
    if (!activeIdRef.current) {
      onSetActiveHistoryId(currentConversationId);
    }

    const newIdx = conversationEntries.length;
    setActiveEntryIdx(newIdx);
    const questionWithContext = buildFullQuestion(question);

    if (mode === 'single') {
      setWorkflowStep('collaborating');
      const agent = AGENTS.find((a) => a.id === selectedMbti);
      if (!agent) return;

      const init: AgentResult = { agentId: agent.id, agentName: agent.roleChinese, mbti: agent.mbti, paradigm: agent.paradigm, content: '', status: 'thinking' };
      const entry: AnalysisResult = { question, timestamp: new Date().toISOString(), agents: [init], dispatchReasoning: `Selected Expert: ${agent.mbti} - ${agent.roleChinese}` };
      setConversationEntries((prev) => [...prev, entry]);

      // Per-expert abort controller and watchdog for single-expert mode.
      const agentAc = new AbortController();
      let watchdog: ReturnType<typeof setTimeout> | undefined;
      const globalAbortHandler = () => agentAc.abort();
      ac.signal.addEventListener('abort', globalAbortHandler);
      const resetWatchdog = () => {
        if (watchdog) clearTimeout(watchdog);
        watchdog = setTimeout(() => {
          console.warn(`[Watchdog] ${agent.roleChinese}(${agent.mbti}) stream stalled; aborting.`);
          agentAc.abort();
        }, 30000);
      };

      let last: AgentResult | null = null;
      try {
        resetWatchdog();
        for await (const r of api.streamAgentResponse(agent.id, questionWithContext, agentAc.signal, deepThinkEnabled)()) {
          resetWatchdog();
          last = r as AgentResult;
          const streamChars = ((last.content || '') + (last.reasoning || '')).length;
          const pct = Math.min(Math.round((streamChars / 800) * 100), last.status === 'completed' ? 100 : 95);
          setAgentProgressSmooth(agent.id, pct);
          scheduleAgentUpdate(newIdx, agent.id, { ...last });
        }
      } catch (e: any) {
        console.warn(`Expert ${agent.roleChinese} stopped or failed:`, e?.name || e);
      } finally {
        if (watchdog) clearTimeout(watchdog);
        ac.signal.removeEventListener('abort', globalAbortHandler);
        flushAgentUpdate(newIdx, agent.id);
        completeOrRemoveAgent(newIdx, agent.id);
        if (last && hasDisplayableAgentAnswer(last, deepThinkEnabled)) setAgentProgressSmooth(agent.id, 100, true);
        else clearAgentProgress(agent.id);
      }
      if (ac.signal.aborted) return;
      if (last && !hasDisplayableAgentAnswer(last, deepThinkEnabled)) last = null;
      setWorkflowStep('completed');
      const fin: AnalysisResult = { ...entry, agents: last ? [{ ...last, status: 'completed' as const }] : [] };
      updateEntry(newIdx, () => fin);
      onHistoryUpdate({ id: currentConversationId, question, entries: entriesRef.current, timestamp: new Date().toISOString() });
      return;
    }

    // Adaptive collaboration
    setWorkflowStep('analyzing');
    try {
      const analysis = await api.analyzeQuestion(questionWithContext, ac.signal);
      if (ac.signal.aborted) return;

      const initialAgents: AgentResult[] = [];
      for (const agentId of analysis.recommendedAgents) {
        const a = AGENTS.find((x) => x.id === agentId);
        if (a) initialAgents.push({ agentId: a.id, agentName: a.roleChinese, mbti: a.mbti, paradigm: a.paradigm, content: '', status: 'thinking' });
      }

      const entry: AnalysisResult = {
        question, timestamp: new Date().toISOString(), agents: initialAgents,
        dispatchReasoning: stripCodeWrapper(analysis.analysis),
        dimensionWeights: analysis.dimensionWeights, wakeupPaths: analysis.wakeupPaths,
      };
      setConversationEntries((prev) => [...prev, entry]);

      setWorkflowStep('waking');
      await new Promise((r) => setTimeout(r, 1500));
      if (ac.signal.aborted) return;

      setWorkflowStep('collaborating');
      const agentPromises = initialAgents.map(async (init) => {
        // Each expert has an isolated abort controller.
        const agentAc = new AbortController();
        let watchdog: ReturnType<typeof setTimeout> | undefined;

        // Propagate global aborts to the expert controller.
        const globalAbortHandler = () => agentAc.abort();
        ac.signal.addEventListener('abort', globalAbortHandler);

        // Watchdog: abort a silent stream after 30 seconds.
        const resetWatchdog = () => {
          if (watchdog) clearTimeout(watchdog);
          watchdog = setTimeout(() => {
          console.warn(`[Watchdog] ${init.agentName}(${init.mbti}) stream stalled; aborting.`);
            agentAc.abort();
          }, 30000);
        };

        let last: AgentResult | null = null;
        try {
          resetWatchdog();
          const stream = api.streamAgentResponse(init.agentId, questionWithContext, agentAc.signal, deepThinkEnabled);
          for await (const r of stream()) {
            resetWatchdog();
            last = r as AgentResult;
            const chars = ((last.content || '') + (last.reasoning || '')).length;
            let pct = 0;
            if (chars < 400) pct = Math.round((chars / 400) * 60);
            else if (chars < 1000) pct = 60 + Math.round(((chars - 400) / 600) * 30);
            else pct = 90 + Math.round(((chars - 1000) / 500) * 10);
            setAgentProgressSmooth(init.agentId, Math.min(pct, last.status === 'completed' ? 100 : 95));
            scheduleAgentUpdate(newIdx, init.agentId, { ...last });
          }
          return agentAc.signal.aborted ? null : last;
        } catch (e: any) {
          console.warn(`Expert ${init.agentName} stopped or failed:`, e?.name || e);
        } finally {
          if (watchdog) clearTimeout(watchdog);
          ac.signal.removeEventListener('abort', globalAbortHandler);
          flushAgentUpdate(newIdx, init.agentId);
          completeOrRemoveAgent(newIdx, init.agentId);
          if (last && hasDisplayableAgentAnswer(last, deepThinkEnabled)) setAgentProgressSmooth(init.agentId, 100, true);
          else clearAgentProgress(init.agentId);
        }
        // In deep-thinking mode, a valid expert must have both answer content and provider-returned reasoning_content.
        if (last && hasDisplayableAgentAnswer(last, deepThinkEnabled)) {
          return { ...last, status: 'completed' as const };
        }
        return last;
      });
      const agentResults = await Promise.all(agentPromises);
      if (ac.signal.aborted) return;

      // Read the latest expert content from state because watchdog aborts can leave Promise results empty.
      const latestEntry = entriesRef.current[newIdx];
      const finalAgents = latestEntry
        ? latestEntry.agents.filter((a) => hasDisplayableAgentAnswer(a, deepThinkEnabled))
        : agentResults.filter((r): r is AgentResult => r !== null && hasDisplayableAgentAnswer(r, deepThinkEnabled));

      if (finalAgents.length === 0) {
        console.warn('[Synthesis] No expert produced a valid output; synthesis skipped.');
        const fallbackSynthesis = 'No expert produced a valid analysis in this round. Please retry or revise the question.';
        const finalEntriesFallback = entriesRef.current.map((e, i) =>
          i === newIdx ? { ...e, synthesis: fallbackSynthesis } : e
        );
        setConversationEntries(finalEntriesFallback);
        setWorkflowStep('completed');
        onHistoryUpdate({ id: currentConversationId, question: finalEntriesFallback[0].question, entries: finalEntriesFallback, timestamp: new Date().toISOString() });
        return;
      }

      setWorkflowStep('synthesizing');

      // Normalize status so the synthesis API only sees completed experts.
      const cleanAgents = finalAgents.map((a) => ({ ...a, status: 'completed' as const }));

      const synthResult = await api.synthesizeResults(cleanAgents, questionWithContext, ac.signal, deepThinkEnabled);
      if (ac.signal.aborted) return;

      const completed: AnalysisResult = {
        ...entry, agents: finalAgents,
        synthesis: cleanContent(synthResult.content),
        synthesisReasoning: synthResult.reasoning,
      };
      updateEntry(newIdx, () => completed);
      setWorkflowStep('completed');

      const finalEntries = entriesRef.current.map((e, i) =>
        i === newIdx ? completed : e
      );
      onHistoryUpdate({ id: currentConversationId, question, entries: finalEntries, timestamp: new Date().toISOString() });
    } catch (e: any) {
      if (e?.name === 'AbortError') return;
      console.error('[Synthesis Crash Log]:', e);
      setWorkflowStep('idle');
    }
  }, [workflowStep, onHistoryUpdate, mode, selectedMbti, conversationEntries.length, updateEntry, buildFullQuestion, onSetActiveHistoryId, scheduleAgentUpdate, flushAgentUpdate, setAgentProgressSmooth, clearAgentProgress, completeOrRemoveAgent, deepThinkEnabled]);

  const handleStop = useCallback(() => {
    abortControllerRef.current?.abort();
    setWorkflowStep('idle');
  }, []);

  const handleDeepThinkToggle = useCallback(() => {
    setDeepThinkEnabled((v) => !v);
  }, []);

  const handleMbtiDropdownToggle = useCallback(() => {
    setShowMbtiDropdown((v) => !v);
  }, []);

  const handleMbtiDropdownClose = useCallback(() => {
    setShowMbtiDropdown(false);
  }, []);

  const isProcessing = workflowStep !== 'idle' && workflowStep !== 'completed';

  return (
    <div className="chat-container">
      <div className="messages-area custom-scrollbar" ref={messagesAreaRef}>
        {conversationEntries.length === 0 && workflowStep === 'idle' && (
          <div className="welcome-message">
            <h1 className="welcome-title">MBTI Multi-Agent Energy Storage Research</h1>
            <p className="welcome-text">Ask an energy-storage question and the system will dispatch the best expert team for parallel deep reasoning.</p>
          </div>
        )}

        {/* Workflow timeline */}
        {workflowStep !== 'idle' && activeEntryIdx !== -1 && (
          <WorkflowTimeline step={workflowStep} />
        )}

        {/* Conversation entries */}
        {conversationEntries.map((entry, idx) => {
          const isActive = idx === activeEntryIdx;
          const entryStep = isActive ? workflowStep : 'completed';
          const visibleAgents = entry.agents.filter((agent) => {
            if (agent.status === 'error') return false;
            return hasAgentVisibleOutput(agent, deepThinkEnabled);
          });

          return (
            <div key={`entry-${idx}`} className="current-conversation">
              {/* User question */}
              <div className="user-question fade-in">
                <span className="question-label">You</span>
                <div className="question-content">{entry.question}</div>
              </div>

              {/* Dispatch decision card */}
              {entry.dimensionWeights && entry.wakeupPaths && (
                <div className="dispatch-card fade-in">
                  <div className="dispatch-card-header">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
                    <span className="dispatch-card-title">Dispatch Center Decision</span>
                    <span className={`dispatch-card-badge ${isActive && entryStep === 'waking' ? 'active' : ''}`}>
                      {isActive && entryStep === 'waking' ? 'Deciding' : 'Decided'}
                    </span>
                  </div>
                  <div className="dispatch-card-body">
                    <div className="dispatch-dimensions">
                      {(Object.keys(entry.dimensionWeights) as (keyof DimensionWeights)[]).map((k) => {
                        const pct = entry.dimensionWeights![k];
                        return (
                          <div key={k} className="dispatch-dim-row">
                            <span className="dispatch-dim-label">{DIM_LABELS[k]}</span>
                            <div className="dispatch-dim-bar"><div className="dispatch-dim-fill" style={{ width: `${pct}%` }} /></div>
                            <span className={`dispatch-dim-pct ${pct >= 20 ? 'over' : ''}`}>{pct}%</span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="dispatch-summary">
                      <ReactMarkdown {...markdownProps}>{buildDispatchReasoning(entry.dimensionWeights, entry.wakeupPaths)}</ReactMarkdown>
                    </div>
                    <div className="dispatch-agents-list">
                      {visibleAgents.map((a) => {
                        const pi = entry.wakeupPaths?.[a.agentId];
                        return (
                          <span key={a.agentId} className={`dispatch-agent-tag ${pi?.path === 'A' ? 'path-a' : 'path-b'}`}>
                            <strong>{a.mbti}</strong> <span className="dispatch-agent-role">{AGENTS.find((x) => x.id === a.agentId)?.roleChinese}</span>
                            <span className="dispatch-agent-path">Path {pi?.path || '-'}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {mode === 'single' && entry.dispatchReasoning && !entry.dimensionWeights && (
                <div className="dispatch-card fade-in">
                  <div className="dispatch-card-header"><span className="dispatch-card-title">Single Expert Mode</span></div>
                  <div className="dispatch-card-body"><p>{entry.dispatchReasoning}</p></div>
                </div>
              )}

              {/* Cluster panel */}
              {isActive && entryStep === 'collaborating' && visibleAgents.length > 1 && (
                <div className="agent-cluster-panel">
                  <div className="cluster-label">Expert Cluster Collaborating</div>
                  <div className="cluster-agents">
                    {visibleAgents.map((a) => (
                      <div key={a.agentId} className="cluster-agent-chip">
                        <span className="cluster-agent-mbti">{a.mbti}</span>
                        <div className="cluster-mini-bar"><div className="cluster-mini-bar-fill" style={{ width: `${agentProgress[a.agentId] || 0}%` }} /></div>
                        <span className="cluster-agent-pct">{agentProgress[a.agentId] || 0}%</span>
                      </div>
                    ))}
                  </div>
                  <div className="cluster-progress-summary">
                    {visibleAgents.filter((a) => a.status === 'completed').length}/{visibleAgents.length} experts completed
                  </div>
                </div>
              )}

              {/* Expert cards */}
              {visibleAgents.length > 0 && (
                <div className="thinker-grid">
                  {visibleAgents.map((agent) => {
                    const pct = agentProgress[agent.agentId] || 0;
                    const isStreaming = agent.status === 'thinking' && (agent.content || agent.reasoning);
                    const displayReasoning = getAgentDisplayReasoning(agent, deepThinkEnabled);

                    return (
                      <div
                        key={agent.agentId}
                        className={`thinker-card ${agent.status === 'completed' ? 'completed' : ''} ${isStreaming ? 'streaming' : ''}`}
                        onClick={() => { if (agent.status === 'completed') { setSelectedAgent(agent); setShowDetailPanel(true); } }}
                      >
                        <div className="card-header">
                          <div className="agent-info-header">
                            <span className="mbti-tag">{agent.mbti}</span>
                            <span className="agent-name-header">{agent.agentName}</span>
                          </div>
                          <span className="paradigm-text">{agent.paradigm}</span>
                        </div>

                        <div className="card-body">
                          {(agent.status === 'thinking' || agent.status === 'completed') && (
                            <div className="agent-local-progress">
                              <div className="local-progress-bar"><div className="local-progress-fill" style={{ width: agent.status === 'completed' ? '100%' : `${pct}%` }} /></div>
                              <span className="local-progress-label">{getProgressLabel(pct)}</span>
                            </div>
                          )}

                          {agent.status === 'thinking' && !agent.content && !agent.reasoning && (
                            <div className="thinking-placeholder">
                              <div className="loading-lines"><div className="loading-line" /><div className="loading-line" /><div className="loading-line" /><div className="loading-line" /></div>
                            </div>
                          )}

                          {/* Reasoning panel */}
                          {displayReasoning && (
                            <details className="think-accordion" open>
                              <summary className="think-summary" onClick={(e) => e.stopPropagation()}>
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                                <span>{agent.status === 'thinking' ? 'Deep Reasoning' : 'Reasoning Complete'}</span>
                                <span className="think-summary-arrow">▾</span>
                              </summary>
                              <div className="think-block-content">
                                <ReactMarkdown key={`think-${agent.agentId}`} {...markdownProps}>{cleanReasoning(cleanContent(displayReasoning))}</ReactMarkdown>
                              </div>
                            </details>
                          )}

                          {/* Final answer */}
                          {agent.content && (
                            <div className={`thinking-content ${isStreaming && !agent.reasoning ? 'streaming-content' : ''}`}>
                              <div className="content-display">
                                <ReactMarkdown key={`md-${agent.agentId}`} {...markdownProps}>{cleanContent(agent.content)}</ReactMarkdown>
                              </div>
                              {agent.status === 'completed' && (
                                <button className="expand-btn" onClick={(e) => { e.stopPropagation(); setSelectedAgent(agent); setShowDetailPanel(true); }}>Expand</button>
                              )}
                            </div>
                          )}

                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Synthesis loading */}
              {isActive && entryStep === 'synthesizing' && (
                <div className="synthesis-loading fade-in">
                  <div className="synthesis-loading-pulse"><div className="pulse-ring" /><div className="pulse-ring delay-1" /><div className="pulse-ring delay-2" /></div>
                  <div className="synthesis-loading-text">
                    <span className="synthesis-loading-title">Running multi-dimensional cross review</span>
                    <span className="synthesis-loading-sub">Integrating {visibleAgents.filter((a) => a.status === 'completed').length} expert reports into a final synthesis...</span>
                  </div>
                  <div className="synthesis-loading-bar"><div className="synthesis-loading-bar-fill" /></div>
                </div>
              )}

              {/* Chief engineer reasoning */}
              {deepThinkEnabled && entry.synthesisReasoning && (
                <details className="think-accordion synthesis-think" open>
                  <summary className="think-summary" onClick={(e) => e.stopPropagation()}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                    <span>Reasoning Complete</span>
                    <span className="think-summary-arrow">▾</span>
                  </summary>
                  <div className="think-block-content">
                    <ReactMarkdown {...markdownProps}>{cleanReasoning(cleanContent(entry.synthesisReasoning))}</ReactMarkdown>
                  </div>
                </details>
              )}

              {/* Integrated answer */}
              {entry.synthesis && (
                <div className="synthesis-answer fade-in">
                  <h3 className="synthesis-heading">Integrated Answer</h3>
                  <div className="synthesis-content">
                    <ReactMarkdown {...markdownProps}>{cleanContent(entry.synthesis)}</ReactMarkdown>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        <div ref={messagesEndRef} />
      </div>

      <ChatInputPanel
        isProcessing={isProcessing}
        mode={mode}
        selectedMbti={selectedMbti}
        deepThinkEnabled={deepThinkEnabled}
        showMbtiDropdown={showMbtiDropdown}
        onModeChange={setMode}
        onSelectedMbtiChange={setSelectedMbti}
        onDeepThinkToggle={handleDeepThinkToggle}
        onMbtiDropdownToggle={handleMbtiDropdownToggle}
        onMbtiDropdownClose={handleMbtiDropdownClose}
        onSend={handleSend}
        onStop={handleStop}
      />

      {/* Detail panel */}
      {showDetailPanel && selectedAgent && (
        <div className="detail-overlay" onClick={() => setShowDetailPanel(false)}>
          <div className="detail-panel slide-in" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h2 className="panel-title">{selectedAgent.mbti} - {selectedAgent.agentName}</h2>
              <button className="close-btn" onClick={() => setShowDetailPanel(false)}>×</button>
            </div>
            <div className="panel-body">
              <div className="agent-detail-info">
                <div className="detail-row"><span className="detail-label">MBTI Type</span><span className="detail-value">{selectedAgent.mbti}</span></div>
                <div className="detail-row"><span className="detail-label">Expert Role</span><span className="detail-value">{selectedAgent.agentName}</span></div>
                <div className="detail-row"><span className="detail-label">R&D Paradigm</span><span className="detail-value">{selectedAgent.paradigm}</span></div>
              </div>
              {(() => {
                const selectedReasoning = getAgentDisplayReasoning(selectedAgent, deepThinkEnabled);
                if (!selectedReasoning) return null;
                return (
                  <div className="detail-think-block">
                    <h4 className="content-heading">Reasoning Process</h4>
                    <div className="content-body think-content">
                      <ReactMarkdown {...markdownProps}>{cleanReasoning(cleanContent(selectedReasoning))}</ReactMarkdown>
                    </div>
                  </div>
                );
              })()}
              <div className="agent-full-content">
                <h4 className="content-heading">Detailed Analysis</h4>
                <div className="content-body">
                  <ReactMarkdown {...markdownProps}>{cleanContent(selectedAgent.content)}</ReactMarkdown>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

