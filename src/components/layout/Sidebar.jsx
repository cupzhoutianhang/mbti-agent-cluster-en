import { Settings, LogOut, Plus, BarChart3 } from 'lucide-react';
import './Sidebar.css';

export default function Sidebar({ clusters = [], selectedCluster, onClusterSelect = () => {} }) {
  return (
    <aside className="sidebar-panel">
      <section className="sidebar-section">
        <div className="section-header"><span>My Clusters</span></div>
        <button className="new-cluster-btn"><Plus size={16} /><span>New Cluster</span></button>
        <div className="cluster-list">
          {clusters.map((cluster) => (
            <button
              key={cluster.id}
              className={`cluster-item ${selectedCluster?.id === cluster.id ? 'active' : ''}`}
              onClick={() => onClusterSelect(cluster)}
            >
              <span className="cluster-name">{cluster.name}</span>
              <span className="cluster-meta">{cluster.memberCount} members | {cluster.todayTasks} tasks today</span>
            </button>
          ))}
        </div>
      </section>

      <section className="sidebar-section stats-section">
        <div className="section-header"><BarChart3 size={16} /><span>Collaboration Stats</span></div>
        <div className="stats-grid">
          <div><span className="stat-value">8</span><span className="stat-label">Today</span></div>
          <div><span className="stat-value">8m</span><span className="stat-label">Avg Time</span></div>
          <div><span className="stat-value">96%</span><span className="stat-label">Satisfaction</span></div>
        </div>
      </section>

      <footer className="sidebar-footer">
        <button><Settings size={16} /><span>Settings</span></button>
        <button><LogOut size={16} /><span>Sign Out</span></button>
      </footer>
    </aside>
  );
}
