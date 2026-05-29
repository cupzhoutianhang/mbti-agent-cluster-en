class DataLoader {
  constructor() {
    this.cachedData = { experts: null, lastLoad: null };
    this.cacheTimeout = 5 * 60 * 1000;
  }

  async loadExperts() {
    if (this.cachedData.experts && this.cachedData.lastLoad && Date.now() - this.cachedData.lastLoad < this.cacheTimeout) {
      return this.cachedData.experts;
    }

    const response = await fetch('/data/experts-complete-16.json');
    if (!response.ok) throw new Error(`Failed to load experts data: ${response.statusText}`);
    const data = await response.json();
    const experts = data.agents || [];
    this.cachedData = { experts, lastLoad: Date.now() };
    return experts;
  }

  async getExpertById(expertId) {
    const experts = await this.loadExperts();
    return experts.find(expert => expert.id === expertId);
  }

  async getExpertsByMBTIType(mbtiType) {
    const experts = await this.loadExperts();
    return experts.filter(expert => expert.mbti_type === mbtiType || expert.mbti === mbtiType);
  }

  async getExpertsByField(field) {
    const experts = await this.loadExperts();
    return experts.filter(expert => expert.field === field);
  }

  async searchExperts(query) {
    const experts = await this.loadExperts();
    const lowerQuery = String(query || '').toLowerCase();
    return experts.filter(expert => [expert.name, expert.role, expert.mbti_type, expert.mbti, expert.field]
      .filter(Boolean)
      .some(value => String(value).toLowerCase().includes(lowerQuery)));
  }

  async getActiveExperts() {
    const experts = await this.loadExperts();
    return experts.filter(expert => expert.status !== 'inactive');
  }

  clearCache() {
    this.cachedData = { experts: null, lastLoad: null };
  }

  async getExpertStats() {
    const experts = await this.loadExperts();
    const stats = { total: experts.length, active: 0, inactive: 0, byField: {}, byMBTI: {} };
    experts.forEach(expert => {
      const active = expert.status !== 'inactive';
      stats[active ? 'active' : 'inactive'] += 1;
      stats.byField[expert.field] = (stats.byField[expert.field] || 0) + 1;
      const mbti = expert.mbti_type || expert.mbti;
      stats.byMBTI[mbti] = (stats.byMBTI[mbti] || 0) + 1;
    });
    return stats;
  }
}

export default new DataLoader();
