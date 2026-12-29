/** Empty and error states of a list, with an optional retry. */
export function StateMessage({ children, onRetry }) {
  return (
    <div className="state-message">
      <span>{children}</span>
      {onRetry && (
        <button type="button" className="btn-plain press-active" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
