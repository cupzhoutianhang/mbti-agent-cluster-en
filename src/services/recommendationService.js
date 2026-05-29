class RecommendationService {
  constructor(analysisService, expertData = []) {
    this.analysisService = analysisService;
    this.expertData = expertData;
    this.thresholds = {
      innovation_high: 7,
      rigor_high: 7,
      practicality_high: 7,
      complexity_high: 7
    };
    this.dimensionWeights = {
      materials_rd: { technical_complexity: 0.25, safety_requirement: 0.20, innovation_level: 0.20, economic_consideration: 0.20, implementability: 0.15 },
      stack_engineering: { technical_complexity: 0.20, safety_requirement: 0.25, innovation_level: 0.15, economic_consideration: 0.25, implementability: 0.15 },
      system_modeling: { technical_complexity: 0.30, safety_requirement: 0.15, innovation_level: 0.25, economic_consideration: 0.15, implementability: 0.15 },
      safety_analysis: { technical_complexity: 0.20, safety_requirement: 0.35, innovation_level: 0.15, economic_consideration: 0.20, implementability: 0.10 },
      system_integration: { technical_complexity: 0.25, safety_requirement: 0.20, innovation_level: 0.15, economic_consideration: 0.25, implementability: 0.15 }
    };
  }

  analyzeProblem(userInput) {
    return this.analysisService.analyzeProblem(userInput);
  }

  recommendExperts(problemAnalysis) {
    const scores = this.expertData.map(expert => ({
      expert,
      matchScore: this.calculateMatchScore(expert, problemAnalysis),
      applicableScenarios: this.checkScenarioMatch(expert, problemAnalysis),
      totalWeight: this.calculateWeightedNeed(expert, problemAnalysis)
    })).sort((a, b) => b.matchScore - a.matchScore);

    const primary = scores.filter(item => item.matchScore >= 70).slice(0, 3);
    const alternative = scores.filter(item => !primary.includes(item)).slice(0, 3);

    return {
      primary,
      alternative,
      allScores: scores,
      reasoning: this.generateReasoning(problemAnalysis, primary, alternative),
      expertCount: Math.max(2, Math.min(4, primary.length || 2))
    };
  }

  calculateWeightedNeed(expert, analysis) {
    const weights = this.dimensionWeights[expert.field] || this.dimensionWeights.system_integration;
    return Object.entries(weights).reduce((sum, [key, weight]) => sum + (Number(analysis[key]) || 0) * weight, 0);
  }

  calculateMatchScore(expert, analysis) {
    const abilities = expert.capabilities || {};
    const abilityScore = Object.values(abilities).reduce((sum, value) => sum + Number(value || 0), 0) / Math.max(1, Object.keys(abilities).length);
    const needScore = this.calculateWeightedNeed(expert, analysis);
    const fieldBonus = analysis.problem_category === expert.field ? 10 : 0;
    return Math.min(100, Math.round(abilityScore * 8 + needScore * 2 + fieldBonus));
  }

  checkScenarioMatch(expert, analysis) {
    const scenarios = expert.optimal_scenarios || [];
    const highInnovation = Number(analysis.innovation_level) >= this.thresholds.innovation_high;
    const highSafety = Number(analysis.safety_requirement) >= this.thresholds.rigor_high;
    return scenarios.filter(scenario => {
      const lower = scenario.toLowerCase();
      return (highInnovation && lower.includes('innovation')) ||
        (highSafety && (lower.includes('safety') || lower.includes('risk') || lower.includes('quality')));
    });
  }

  generateReasoning(_analysis, primary, alternative) {
    const primaryNames = primary.map(item => item.expert.name).join(' + ') || 'no primary expert';
    const alternativeNames = alternative.map(item => item.expert.name).join(' + ') || 'no backup expert';
    return [
      `Path A selects ${primaryNames} for the strongest match to the technical need.`,
      `Path B keeps ${alternativeNames} as broader engineering and safety coverage.`
    ].join('\n');
  }
}

export default RecommendationService;
