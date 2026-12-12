export default function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 40 40" fill="none" stroke="#5b4585" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="5" y="8" width="30" height="27" rx="5" />
        <path d="M5 16h30M13 4v7M27 4v7" />
        <path d="m14 26 4 4 8-8" />
      </svg>
      <div>
        <div className="brand-name">TaskManager</div>
        <div className="brand-tag">Your personal student planner</div>
      </div>
    </div>
  );
}