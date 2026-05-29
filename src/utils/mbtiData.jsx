export const mockAgents = [
  { id: 'INTJ-C', name: 'INTJ Architect', mbti: 'INTJ', role: 'Architect', status: 'active', capabilities: ['Architecture design', 'System planning', 'Technical innovation'] },
  { id: 'ISTJ-E', name: 'ISTJ Engineer', mbti: 'ISTJ', role: 'Engineer', status: 'active', capabilities: ['Engineering technology', 'Manufacturing process', 'Quality control'] },
  { id: 'ENTJ-M', name: 'ENTJ Manager', mbti: 'ENTJ', role: 'Manager', status: 'active', capabilities: ['Project management', 'Decision coordination', 'Resource allocation'] }
];

export const mockClusters = [
  { id: 'cluster-1', name: 'Energy Storage System Design Team', memberCount: 3, todayTasks: 5, collaborationTime: '10m 32s', consensusRate: 92 },
  { id: 'cluster-2', name: 'Battery Materials R&D Team', memberCount: 4, todayTasks: 3, collaborationTime: '8m 15s', consensusRate: 88 }
];

export const clusterTemplates = [
  { id: 'golden-triangle', name: 'Golden Triangle', members: ['INTJ', 'ISTJ', 'ENTJ'], description: 'System design, engineering implementation, and project management' },
  { id: 'materials-rd', name: 'Materials R&D', members: ['INTJ', 'INTP', 'ENTP'], description: 'Material design, theoretical innovation, and engineering realization' }
];