import { useState } from 'react';

export const useChatMessages = (clusterId) => {
  const [messages, setMessages] = useState(() => (
    clusterId
      ? [{
          id: 1,
          type: 'user',
          content: 'Design an efficient energy-storage system with clear cost and safety constraints.',
          timestamp: new Date()
        }]
      : []
  ));
  const [isLoading, setIsLoading] = useState(false);

  const API_BASE_URL = 'https://api.siliconflow.cn/v1/chat/completions';
  const API_KEY = import.meta.env.VITE_DEEPSEEK_API_KEY || import.meta.env.VITE_SILICONFLOW_API_KEY;
  const MODEL_NAME = import.meta.env.VITE_MODEL || 'deepseek-ai/DeepSeek-V4-Flash';

  const sendToAI = async (userMessage) => {
    if (!API_KEY) {
      alert('Please configure VITE_DEEPSEEK_API_KEY or VITE_SILICONFLOW_API_KEY in your .env file.');
      return '';
    }

    setIsLoading(true);
    try {
      const response = await fetch(API_BASE_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: MODEL_NAME,
          messages: [
            { role: 'system', content: 'You are an MBTI multi-agent assistant for energy-storage research. Answer professionally in English.' },
            { role: 'user', content: userMessage }
          ],
          temperature: 0.7
        })
      });

      const data = await response.json();
      return data.choices?.[0]?.message?.content || '';
    } catch (error) {
      console.error('API call failed:', error);
      return 'The AI call failed. Please check the API key or network connection.';
    } finally {
      setIsLoading(false);
    }
  };

  const addMessage = async (message) => {
    setMessages((prev) => [...prev, message]);
    const aiReply = await sendToAI(message.content);
    setMessages((prev) => [
      ...prev,
      {
        id: Date.now(),
        type: 'agent',
        agentId: 'INTJ-C',
        content: aiReply,
        timestamp: new Date()
      }
    ]);
  };

  const updateMessage = (messageId, updates) => {
    setMessages(prev => prev.map(msg => msg.id === messageId ? { ...msg, ...updates } : msg));
  };

  return { messages, addMessage, updateMessage, isLoading };
};
