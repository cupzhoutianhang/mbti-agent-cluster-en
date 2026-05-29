const API_CONFIG = {
  siliconflow: {
    baseURL: import.meta.env.VITE_API_BASE_URL || 'https://api.siliconflow.cn/v1',
    apiKey: import.meta.env.VITE_DEEPSEEK_API_KEY || import.meta.env.VITE_SILICONFLOW_API_KEY || '',
    model: import.meta.env.VITE_MODEL || 'deepseek-ai/DeepSeek-V4-Flash',
    timeout: 120000,
    maxRetries: 3
  }
};

export default API_CONFIG;
