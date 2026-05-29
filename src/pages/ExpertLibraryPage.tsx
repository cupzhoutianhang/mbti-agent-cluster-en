import { useState } from 'react';
import { AGENTS } from '../data/agents';
import { Agent } from '../types/agent';

function fallbackSvg(size: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect fill="#E5E7EB" width="${size}" height="${size}"/><text x="50%" y="54%" text-anchor="middle" fill="#6B7280" font-size="${Math.round(size / 3)}">MBTI</text></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

export default function ExpertLibraryPage() {
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);

  return (
    <div className="library-container">
      <div className="expert-list">
        {AGENTS.map((agent, index) => (
          <div
            key={agent.id}
            className={`expert-item ${selectedAgent?.id === agent.id ? 'selected' : ''}`}
            onClick={() => setSelectedAgent(agent)}
            style={{ animationDelay: `${index * 50}ms` }}
          >
            <div className="expert-avatar-small">
              <img
                src={agent.image}
                alt={agent.roleChinese}
                onError={(e) => { e.currentTarget.src = fallbackSvg(40); }}
              />
            </div>
            <div className="expert-info-small">
              <div className="expert-mbti">{agent.mbti} {agent.mbtiChinese}</div>
              <div className="expert-role-small">{agent.roleChinese}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="expert-detail">
        {selectedAgent ? (
          <div className="detail-content fade-in">
            <div className="detail-header">
              <h2 className="agent-name-large">{selectedAgent.roleChinese}</h2>
              <button className="close-button" onClick={() => setSelectedAgent(null)} aria-label="Close">X</button>
            </div>

            <div className="detail-info">
              <div className="info-row"><span className="info-label">MBTI Type</span><span className="info-value">{selectedAgent.mbti} {selectedAgent.mbtiChinese}</span></div>
              <div className="info-row"><span className="info-label">Expert Role</span><span className="info-value">{selectedAgent.roleEnglish}</span></div>
              <div className="info-row"><span className="info-label">R&D Paradigm</span><span className="info-value">{selectedAgent.paradigm}</span></div>
              <div className="info-row"><span className="info-label">Expert ID</span><span className="info-value">{selectedAgent.id}</span></div>
            </div>

            <div className="agent-avatar-large">
              <img
                src={selectedAgent.image}
                alt={selectedAgent.roleChinese}
                className="large-avatar"
                onError={(e) => { e.currentTarget.src = fallbackSvg(120); }}
              />
            </div>
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-icon">MBTI</div>
            <div className="empty-text">Select an expert on the left to view details</div>
          </div>
        )}
      </div>

      <div className="action-area">
        {selectedAgent ? (
          <>
            <button className="action-button primary"><span className="action-icon">AI</span><span>Deep Think</span></button>
            <button className="action-button secondary"><span className="action-icon">WEB</span><span>Web Search</span></button>
          </>
        ) : (
          <div className="action-placeholder"><p>Please select an expert first</p></div>
        )}
      </div>
    </div>
  );
}
