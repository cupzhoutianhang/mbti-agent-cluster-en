import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Users, Clock, MessageSquare, CheckCircle, BarChart3 } from 'lucide-react';
import ChatContainer from '../chat/ChatContainer';
import { useChatMessages } from '../../hooks/useChatMessages';
import { useAgentState } from '../../hooks/useAgentState';
import './CollaborationPanel.css';

const CollaborationPanel = ({ cluster, isOpen }) => {
  const [userInput, setUserInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [activeTab, setActiveTab] = useState('chat');
  const messagesEndRef = useRef(null);

  const { messages, addMessage } = useChatMessages(cluster?.id);
  const { agents } = useAgentState();

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = () => {
    if (!userInput.trim()) return;

    addMessage({
      id: Date.now(),
      type: 'user',
      content: userInput,
      timestamp: new Date()
    });

    setUserInput('');
    setIsTyping(true);

    setTimeout(() => {
      addMessage({
        id: Date.now() + 1,
        type: 'agent',
        agentId: 'INTJ',
        content: '[Architecture view] I recommend a modular design with layered energy-management control, BMS/PCS coordination, and system-level fault tolerance.',
        timestamp: new Date()
      });
      setIsTyping(false);
    }, 1500);
  };

  const tabs = [
    { id: 'chat', label: 'Live Chat', icon: MessageSquare },
    { id: 'stats', label: 'Collaboration Stats', icon: BarChart3 }
  ];

  const quickActions = [
    { id: 'wakeup', label: 'Smart Dispatch', action: () => alert('Smart dispatch') },
    { id: 'adjust', label: 'Adjust Team', action: () => alert('Adjust team') },
    { id: 'pause', label: 'Pause Collaboration', action: () => alert('Pause collaboration') },
    { id: 'restart', label: 'Restart', action: () => alert('Restart collaboration') }
  ];

  if (!isOpen) return null;

  return (
    <div className="collaboration-panel">
      <div className="collaboration-header">
        <div className="cluster-info">
          <h2 className="cluster-title">{cluster?.name || 'No cluster selected'}</h2>
          <div className="cluster-meta">
            <span className="meta-item"><Users size={16} />{cluster?.memberCount || 0} members online</span>
            <span className="meta-item"><Clock size={16} />Collaborating for {cluster?.collaborationTime || '0 min'}</span>
            <span className="meta-item"><CheckCircle size={16} />Consensus {cluster?.consensusRate || 0}%</span>
          </div>
        </div>

        <div className="cluster-actions">
          <motion.button
            className="action-btn primary"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => alert('Export report')}
          >
            <CheckCircle size={18} />
            <span>Export Report</span>
          </motion.button>
        </div>
      </div>

      <div className="tabs-container">
        {tabs.map(tab => (
          <motion.button
            key={tab.id}
            className={`tab-item ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.95 }}
          >
            <tab.icon size={18} />
            <span>{tab.label}</span>
          </motion.button>
        ))}
      </div>

      <div className="collaboration-content">
        <AnimatePresence mode="wait">
          {activeTab === 'chat' && (
            <motion.div
              key="chat"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="tab-content chat-content"
            >
              <ChatContainer
                messages={messages}
                isTyping={isTyping}
                messagesEndRef={messagesEndRef}
                agents={agents}
              />

              <div className="chat-input-container">
                <textarea
                  className="chat-input"
                  placeholder="Enter your task description..."
                  value={userInput}
                  onChange={(e) => setUserInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  rows={3}
                />
                <motion.button
                  className="send-btn"
                  onClick={handleSendMessage}
                  disabled={!userInput.trim()}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  Send
                </motion.button>
              </div>
            </motion.div>
          )}

          {activeTab === 'stats' && (
            <motion.div
              key="stats"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="tab-content stats-content"
            >
              <div className="stats-placeholder">
                <div className="stats-icon">STATS</div>
                <h3>Collaboration Stats</h3>
                <p>Detailed collaboration metrics will be shown here.</p>
                <div className="mock-stats">
                  <div className="mock-stat"><span className="mock-label">Total sessions</span><span className="mock-value">156</span></div>
                  <div className="mock-stat"><span className="mock-label">Average satisfaction</span><span className="mock-value">4.8/5.0</span></div>
                  <div className="mock-stat"><span className="mock-label">Average duration</span><span className="mock-value">8m 32s</span></div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="quick-actions">
        {quickActions.map(action => (
          <motion.button
            key={action.id}
            className="quick-btn"
            onClick={action.action}
            whileHover={{ scale: 1.05, y: -2 }}
            whileTap={{ scale: 0.95 }}
          >
            <span className="quick-text">{action.label}</span>
          </motion.button>
        ))}
      </div>
    </div>
  );
};

export default CollaborationPanel;
