export default function ChatContainer({ messages = [], isTyping = false, copyMessage = () => {} }) {
  return (
    <div className="chat-container-panel">
      <div className="chat-messages">
        {messages.map((message) => (
          <div key={message.id} className={`chat-message ${message.type || 'agent'}`}>
            <div className="message-header">
              <span className="message-author">{message.type === 'user' ? 'User' : message.agentName || 'Expert'}</span>
              <button onClick={() => copyMessage(message.content)} title="Copy">Copy</button>
            </div>
            <div className="message-content">{message.content}</div>
          </div>
        ))}
        {isTyping && <div className="typing-text">INTJ Architect is typing...</div>}
      </div>
    </div>
  );
}
