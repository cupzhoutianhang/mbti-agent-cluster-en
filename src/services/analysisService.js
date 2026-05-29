class AnalysisService {
  constructor() {
    this.dimensionWeights = {
      materials_rd: { technical_complexity: 0.25, safety_requirement: 0.20, innovation_level: 0.20, economic_consideration: 0.20, implementability: 0.15 },
      stack_engineering: { technical_complexity: 0.20, safety_requirement: 0.25, innovation_level: 0.15, economic_consideration: 0.25, implementability: 0.15 },
      system_modeling: { technical_complexity: 0.30, safety_requirement: 0.15, innovation_level: 0.25, economic_consideration: 0.15, implementability: 0.15 },
      safety_analysis: { technical_complexity: 0.20, safety_requirement: 0.35, innovation_level: 0.15, economic_consideration: 0.20, implementability: 0.10 },
      system_integration: { technical_complexity: 0.25, safety_requirement: 0.20, innovation_level: 0.15, economic_consideration: 0.25, implementability: 0.15 }
    };

    this.keywords = {
      materials_rd: ['material', 'electrode', 'cathode', 'anode', 'electrolyte', 'solid-state', 'SEI', 'lithium', 'sodium', 'silicon', 'LFP', 'NCM'],
      stack_engineering: ['stack', 'process', 'manufacturing', 'thermal', 'packaging', 'BMS', 'PCS', 'power'],
      system_modeling: ['model', 'simulation', 'digital twin', 'SOC', 'SOH', 'algorithm', 'optimization', 'AI', 'machine learning'],
      safety_analysis: ['safety', 'thermal runaway', 'short circuit', 'failure', 'risk', 'protection', 'monitoring', 'alarm'],
      system_integration: ['integration', 'EMS', 'dispatch', 'optimization', 'peak shaving', 'storage', 'system', 'platform']
    };
  }

  analyzeProblem(userInput) {
    return {
      technical_complexity: this.estimateComplexity(userInput),
      safety_requirement: this.estimateSafety(userInput),
      innovation_level: this.estimateInnovation(userInput),
      economic_consideration: this.estimateEconomic(userInput),
      implementability: this.estimateImplementability(userInput),
      problem_category: this.classifyProblem(userInput),
      keywords_found: this.extractKeywords(userInput)
    };
  }

  estimateComplexity(input) {
    return this.scoreByKeywords(input, ['model', 'simulation', 'algorithm', 'AI', 'optimization', 'integration', 'system'], ['design', 'control', 'strategy', 'mechanism']);
  }

  estimateSafety(input) {
    return this.scoreByKeywords(input, ['safety', 'protection', 'risk', 'failure', 'thermal runaway', 'short circuit', 'quality', 'reliability'], ['standard', 'stability', 'consistency']);
  }

  estimateInnovation(input) {
    return this.scoreByKeywords(input, ['innovation', 'breakthrough', 'novel', 'frontier', 'advanced'], ['improve', 'upgrade', 'enhance', 'optimize']);
  }

  estimateEconomic(input) {
    return this.scoreByKeywords(input, ['cost', 'economic', 'benefit', 'profit', 'investment', 'budget'], ['reduce', 'save', 'control', 'evaluate']);
  }

  estimateImplementability(input) {
    return this.scoreByKeywords(input, ['implementation', 'deployment', 'application', 'engineering', 'manufacturing'], ['design', 'develop', 'test', 'validate']);
  }

  scoreByKeywords(input, highWords, mediumWords) {
    const lower = String(input || '').toLowerCase();
    let score = 5;
    if (highWords.some(word => lower.includes(word.toLowerCase()))) score += 3;
    if (mediumWords.some(word => lower.includes(word.toLowerCase()))) score += 1.5;
    if (lower.length > 100) score += 1;
    if (lower.length > 200) score += 1;
    return Math.min(10, Math.round(score));
  }

  classifyProblem(input) {
    const lower = String(input || '').toLowerCase();
    let bestCategory = 'system_integration';
    let maxMatches = 0;
    for (const [category, words] of Object.entries(this.keywords)) {
      const matches = words.filter(word => lower.includes(word.toLowerCase())).length;
      if (matches > maxMatches) {
        maxMatches = matches;
        bestCategory = category;
      }
    }
    return bestCategory;
  }

  extractKeywords(input) {
    const lower = String(input || '').toLowerCase();
    const found = [];
    for (const [category, words] of Object.entries(this.keywords)) {
      const keywords = words.filter(word => lower.includes(word.toLowerCase()));
      if (keywords.length) found.push({ category, keywords });
    }
    return found;
  }
}

export default AnalysisService;
