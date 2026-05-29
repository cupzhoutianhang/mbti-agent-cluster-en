import { useState } from 'react';
import { mockAgents, mockClusters, clusterTemplates } from '../utils/mbtiData';

export const useAgentState = () => {
  const [agents] = useState(mockAgents);
  const [clusters] = useState(mockClusters);
  const [templates] = useState(clusterTemplates);

  const getAgentById = (id) => agents.find(agent => agent.id === id);

  const getAgentStats = () => ({
    collaborations: Math.floor(Math.random() * 50) + 20,
    consensusRate: Math.floor(Math.random() * 20) + 80,
    rating: (Math.random() * 0.5 + 4.5).toFixed(1)
  });

  const loadClusters = async () => new Promise((resolve) => {
    setTimeout(() => resolve(mockClusters), 500);
  });

  const loadTemplates = async () => new Promise((resolve) => {
    setTimeout(() => resolve(clusterTemplates), 500);
  });

  return {
    agents,
    clusters,
    templates,
    getAgentById,
    getAgentStats,
    loadClusters,
    loadTemplates
  };
};
