import API_CONFIG from './apiConfig.js';

class SiliconFlowService {
  constructor() {
    this.apiKey = API_CONFIG.siliconflow.apiKey;
    this.baseURL = API_CONFIG.siliconflow.baseURL;
    this.model = API_CONFIG.siliconflow.model;
    this.timeout = API_CONFIG.siliconflow.timeout;
  }

  async analyzeProblem(userInput) {
    const prompt = 'Analyze the following energy-storage question and return JSON only.\n\n' +
      'Question: ' + userInput + '\n\n' +
      'Schema:\n' +
      '{\n' +
      '  "technical_complexity": 1-10,\n' +
      '  "safety_requirement": 1-10,\n' +
      '  "innovation_level": 1-10,\n' +
      '  "economic_consideration": 1-10,\n' +
      '  "implementability": 1-10,\n' +
      '  "problem_category": "materials_rd|stack_engineering|system_modeling|safety_analysis|system_integration"\n' +
      '}';

    try {
      const response = await this.callAPI([
        { role: 'system', content: 'You are an energy-storage domain analyst. Return professional, precise English output.' },
        { role: 'user', content: prompt }
      ]);
      return this.parseAnalysis(response);
    } catch (error) {
      console.error('SiliconFlow analysis failed:', error);
      return this.getFallbackAnalysis();
    }
  }

  async getExpertResponse(expertId, problem, context = '') {
    const experts = await this.loadExpertsData();
    const expert = experts.find(e => e.id === expertId || e.mbti === expertId || e.mbti_type === expertId);
    if (!expert) throw new Error('Expert not found: ' + expertId);

    try {
      const response = await this.callAPI([
        { role: 'system', content: this.getSystemPrompt(expert) },
        { role: 'user', content: this.generateExpertPrompt(expert, problem, context) }
      ]);
      const content = response.choices?.[0]?.message?.content || '';
      return { expertId, response: content, timestamp: new Date(), confidence: this.calculateConfidence(content, expert) };
    } catch (error) {
      console.error('Expert ' + expertId + ' response failed:', error);
      return { expertId, error: error.message, timestamp: new Date(), retryAvailable: true };
    }
  }

  generateExpertPrompt(expert, problem, context) {
    const capabilities = Object.entries(expert.capabilities || {}).map(([key, value]) => '- ' + this.translateCapability(key) + ': ' + value + '/10').join('\n');
    const scenarios = (expert.optimal_scenarios || []).map(s => '- ' + s).join('\n');
    const contextText = context ? '\nOther expert viewpoints:\n' + context + '\n' : '';
    return 'You are ' + expert.name + ', specializing in ' + expert.field + '.\n\n' +
      'Core capabilities:\n' + capabilities + '\n\n' +
      'Best-fit scenarios:\n' + scenarios + '\n' + contextText +
      'Analyze this energy-storage problem in English with technical rigor and actionable recommendations:\n\n' + problem;
  }

  getSystemPrompt(expert) {
    return 'You are ' + expert.name + ', an energy-storage expert focused on ' + expert.field + '. Keep the answer rigorous, practical, and explicit about risks or uncertainty.';
  }

  translateCapability(key) {
    const translations = {
      theoretical_innovation: 'Theoretical innovation',
      system_architecture: 'System architecture',
      engineering_implementation: 'Engineering implementation',
      economic_analysis: 'Economic analysis',
      system_evaluation: 'System evaluation',
      process_validation: 'Process validation'
    };
    return translations[key] || key;
  }

  async callAPI(messages) {
    if (!this.apiKey) throw new Error('Missing SiliconFlow API key. Set VITE_DEEPSEEK_API_KEY or VITE_SILICONFLOW_API_KEY.');
    const response = await fetch(this.baseURL + '/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + this.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.model, messages, temperature: 0.7, max_tokens: 2000, stream: false })
    });
    if (!response.ok) throw new Error('API Error: ' + response.status);
    return response.json();
  }

  parseAnalysis(response) {
    try {
      const content = response.choices?.[0]?.message?.content || '';
      const jsonMatch = content.match(/{[sS]*}/);
      return jsonMatch ? JSON.parse(jsonMatch[0]) : this.getFallbackAnalysis();
    } catch (error) {
      console.error('Failed to parse analysis:', error);
      return this.getFallbackAnalysis();
    }
  }

  getFallbackAnalysis() {
    return {
      technical_complexity: 7.5,
      safety_requirement: 8,
      innovation_level: 7,
      economic_consideration: 7.5,
      implementability: 8,
      problem_category: 'system_integration'
    };
  }

  async loadExpertsData() {
    try {
      const response = await fetch('/data/experts-complete-16.json');
      const data = await response.json();
      return data.agents || [];
    } catch (error) {
      console.error('Failed to load expert data:', error);
      return [];
    }
  }

  calculateConfidence(response, expert) {
    const text = String(response || '');
    let confidence = 0.7;
    if (text.length > 500) confidence += 0.1;
    if (text.length > 1000) confidence += 0.1;
    if (/\d+\.|-|\*/.test(text)) confidence += 0.05;
    if (expert?.historical_performance?.materials_rd > 90) confidence += 0.05;
    return Math.min(0.95, Math.round(confidence * 100) / 100);
  }
}

export default SiliconFlowService;