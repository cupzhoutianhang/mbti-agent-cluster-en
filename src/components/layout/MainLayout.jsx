import Sidebar from './Sidebar';
import './MainLayout.css';

export default function MainLayout({ children, clusters = [], selectedCluster, onClusterSelect }) {
  return (
    <div className="main-layout">
      <header className="top-navbar">
        <div className="logo-section"><h1 className="logo-text">MBTI Energy Multi-Agent System</h1></div>
        <div className="user-section"><span>User</span></div>
      </header>
      <div className="layout-body">
        <Sidebar clusters={clusters} selectedCluster={selectedCluster} onClusterSelect={onClusterSelect} />
        <main className="content-area">{children}</main>
      </div>
    </div>
  );
}
