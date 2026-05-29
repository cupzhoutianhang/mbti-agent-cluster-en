export interface Agent {
  id: string;
  image: string;
  mbti: string;
  mbtiChinese: string;
  roleEnglish: string;
  roleChinese: string;
  paradigm: string;
  mbtiId: string;
}

export interface AgentResult {
  agentId: string;
  agentName: string;
  mbti: string;
  paradigm: string;
  content: string;
  reasoning?: string;
  status: 'thinking' | 'completed' | 'error';
  summary?: string;
}

export interface AnalysisResult {
  question: string;
  timestamp: string;
  agents: AgentResult[];
  synthesis?: string;
  synthesisReasoning?: string;
  dispatchReasoning?: string;
  dimensionWeights?: DimensionWeights;
  wakeupPaths?: Record<string, WakeupPathInfo>;
}

export interface DimensionWeights {
  materials: number;
  engineering: number;
  modeling: number;
  safety: number;
  integration: number;
}

export interface WakeupPathInfo {
  mbti: string;
  path: 'A' | 'B';
  matchScore: number;
  triggerDimension?: string;
}

export interface QuestionAnalysis {
  recommendedAgents: string[];
  analysis: string;
  dimensionWeights: DimensionWeights;
  wakeupPaths: Record<string, WakeupPathInfo>;
}

export type WorkflowStep = 'idle' | 'analyzing' | 'waking' | 'collaborating' | 'synthesizing' | 'completed';
